import SwaggerParser from "@apidevtools/swagger-parser";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openapiSpec } from "../../src/app.js";
import { seedLarge } from "../../src/db/seed.js";
import { bootstrap, hasDb } from "./setup.js";

describe.skipIf(!hasDb)("Research portal API (PostgreSQL)", () => {
  let ctx, client, client2, analyst, analyst2, admin;

  beforeAll(async () => {
    ctx = await bootstrap({ seed: true });
    [client, client2, analyst, analyst2, admin] = await Promise.all(
      ["client@demo.com", "client2@demo.com", "analyst@demo.com", "analyst2@demo.com", "admin@demo.com"]
        .map((e) => ctx.login(e)),
    );
  });
  afterAll(() => ctx?.pool.end());

  const newRequest = (who, title = "Evaluate observability vendors for 2027") =>
    who.post("/api/requests", {
      title,
      category: "vendor_evaluation",
      description: "We need a comparison of the top observability vendors with pricing.",
      priority: "high",
    });

  // ---------------------------------------------------------------- auth
  describe("authentication", () => {
    it("registers a client - role cannot be self-assigned", async () => {
      const res = await ctx.api.post("/api/auth/register").send({
        email: "New.User@Example.com", name: "New User", password: "longpassword1", role: "admin",
      });
      expect(res.status).toBe(201);
      expect(res.body.user.role).toBe("client");
      expect(res.body.user.email).toBe("new.user@example.com");
      expect(res.body.user.password_hash).toBeUndefined();
    });

    it("rejects weak passwords and duplicate e-mails", async () => {
      const weak = await ctx.api.post("/api/auth/register")
        .send({ email: "w@x.com", name: "Weak", password: "short" });
      expect(weak.status).toBe(400);
      expect(weak.body.error.details[0].field).toBe("password");
      const dup = await ctx.api.post("/api/auth/register")
        .send({ email: "CLIENT@demo.com", name: "Dup", password: "longpassword1" });
      expect(dup.status).toBe(409);
    });

    it("gives the same error for unknown e-mail and wrong password", async () => {
      const a = await ctx.api.post("/api/auth/login").send({ email: "nobody@x.com", password: "x" });
      const b = await ctx.api.post("/api/auth/login").send({ email: "client@demo.com", password: "x" });
      expect(a.status).toBe(401);
      expect(a.body).toEqual(b.body);
    });

    it("protects endpoints and returns the current user", async () => {
      expect((await ctx.api.get("/api/requests")).status).toBe(401);
      const me = await analyst.get("/api/auth/me");
      expect(me.body.user.email).toBe("analyst@demo.com");
    });

    it("blocks deactivated users from logging in", async () => {
      const created = await admin.post("/api/users", {
        email: "temp@demo.com", name: "Temp Analyst", password: "Password123!", role: "analyst",
      });
      await admin.patch(`/api/users/${created.body.user.id}`, { isActive: false });
      const res = await ctx.api.post("/api/auth/login").send({ email: "temp@demo.com", password: "Password123!" });
      expect(res.status).toBe(401);
    });
  });

  // ---------------------------------------------------------------- RBAC
  describe("role-based access control", () => {
    it("only clients can submit requests", async () => {
      expect((await newRequest(analyst)).status).toBe(403);
      expect((await newRequest(client)).status).toBe(201);
    });

    it("clients only ever see their own requests (404 for others)", async () => {
      const mine = await client.get("/api/requests?limit=100");
      expect(mine.body.items.every((r) => r.client_name === "Chris Client")).toBe(true);
      const theirs = (await client2.get("/api/requests?limit=1")).body.items[0];
      expect((await client.get(`/api/requests/${theirs.id}`)).status).toBe(404);
    });

    it("analysts see their assignments plus the triage queue, not colleagues' work", async () => {
      const items = (await analyst.get("/api/requests?limit=100")).body.items;
      expect(items.length).toBeGreaterThan(0);
      for (const r of items) {
        expect(r.status === "SUBMITTED" || r.assignee_id === analyst.user.id).toBe(true);
      }
      const colleague = (await admin.get(`/api/requests?limit=100`)).body.items
        .find((r) => r.assignee_id === analyst2.user.id && r.status === "IN_PROGRESS");
      expect((await analyst.get(`/api/requests/${colleague.id}`)).status).toBe(404);
    });

    it("only admins manage users; analysts may list analysts for triage", async () => {
      expect((await analyst.get("/api/users")).status).toBe(403);
      expect((await client.get("/api/users/analysts")).status).toBe(403);
      const analysts = (await analyst.get("/api/users/analysts")).body.items;
      expect(analysts.map((a) => a.email)).toContain("analyst2@demo.com");
      expect(analysts[0]).toHaveProperty("open_requests");
      const self = await admin.patch(`/api/users/${admin.user.id}`, { role: "client" });
      expect(self.status).toBe(400);
    });

    it("hides internal notes from clients and forbids clients from writing them", async () => {
      const id = (await newRequest(client)).body.request.id;
      await admin.post(`/api/requests/${id}/comments`, { body: "Client is price-sensitive", internal: true });
      await client.post(`/api/requests/${id}/comments`, { body: "Any update?" });
      expect((await client.post(`/api/requests/${id}/comments`, { body: "x", internal: true })).status).toBe(403);

      const asClient = (await client.get(`/api/requests/${id}`)).body.comments;
      const asAdmin = (await admin.get(`/api/requests/${id}`)).body.comments;
      expect(asClient.map((c) => c.body)).toEqual(["Any update?"]);
      expect(asAdmin).toHaveLength(2);
    });
  });

  // ---------------------------------------------------------------- workflow
  describe("workflow", () => {
    it("runs submission -> triage -> processing -> delivery with an audit trail", async () => {
      const id = (await newRequest(client)).body.request.id;
      const detail = await analyst.get(`/api/requests/${id}`);
      expect(detail.body.availableActions.map((a) => a.action).sort()).toEqual(["reject", "triage"]);

      const triaged = await analyst.post(`/api/requests/${id}/transitions`, {
        action: "triage", assigneeId: analyst.user.id, dueDate: "2027-01-15", note: "mine",
      });
      expect(triaged.status).toBe(200);
      expect(triaged.body.request).toMatchObject({ status: "TRIAGED", assignee_name: "Arjun Analyst", due_date: "2027-01-15" });
      expect(triaged.body.availableActions.map((a) => a.action)).toEqual(["start"]);

      expect((await analyst.post(`/api/requests/${id}/transitions`, { action: "start" })).status).toBe(200);
      const delivered = await analyst.post(`/api/requests/${id}/transitions`, {
        action: "deliver",
        deliverable: { title: "Observability brief", summary: "Vendor A leads on price.", content: "Full analysis here." },
      });
      expect(delivered.body.request.status).toBe("DELIVERED");
      expect(delivered.body.request.delivered_at).toBeTruthy();

      const view = (await client.get(`/api/requests/${id}`)).body;
      expect(view.events.map((e) => e.action)).toEqual(["submit", "triage", "start", "deliver"]);
      expect(view.deliverables[0]).toMatchObject({ version: 1, title: "Observability brief" });
      expect(view.availableActions.map((a) => a.action)).toEqual(["request_revision"]);
    });

    it("supports a revision loop with versioned deliverables", async () => {
      const id = (await newRequest(client)).body.request.id;
      await admin.post(`/api/requests/${id}/transitions`, { action: "triage", assigneeId: analyst.user.id });
      await analyst.post(`/api/requests/${id}/transitions`, { action: "start" });
      const d = { title: "Brief", summary: "First version summary", content: "First version content" };
      await analyst.post(`/api/requests/${id}/transitions`, { action: "deliver", deliverable: d });
      const rev = await client.post(`/api/requests/${id}/transitions`, { action: "request_revision", note: "Add pricing" });
      expect(rev.body.request.status).toBe("IN_PROGRESS");
      await analyst.post(`/api/requests/${id}/transitions`, {
        action: "deliver", deliverable: { ...d, summary: "Second version with pricing" },
      });
      const versions = (await client.get(`/api/requests/${id}`)).body.deliverables.map((x) => x.version);
      expect(versions).toEqual([2, 1]);
    });

    it("enforces who may act and from which status", async () => {
      const id = (await newRequest(client)).body.request.id;
      const t = (who, body) => who.post(`/api/requests/${id}/transitions`, body);
      expect((await t(client, { action: "triage", assigneeId: analyst.user.id })).status).toBe(403);
      expect((await t(analyst, { action: "start" })).status).toBe(409);
      expect((await t(admin, { action: "triage", assigneeId: client.user.id })).status).toBe(409); // not an analyst
      expect((await t(admin, { action: "triage" })).status).toBe(400);
      await t(admin, { action: "triage", assigneeId: analyst2.user.id });
      expect((await t(analyst, { action: "start" })).status).toBe(404); // no longer visible to analyst 1
      expect((await t(analyst2, { action: "deliver" })).status).toBe(409);
    });

    it("detects lost updates with optimistic locking (expectedVersion)", async () => {
      const r = (await newRequest(client)).body.request;
      const ok = await admin.post(`/api/requests/${r.id}/transitions`, {
        action: "triage", assigneeId: analyst.user.id, expectedVersion: r.version,
      });
      expect(ok.status).toBe(200);
      const stale = await admin.post(`/api/requests/${r.id}/transitions`, {
        action: "reassign", assigneeId: analyst2.user.id, expectedVersion: r.version,
      });
      expect(stale.status).toBe(409);
      expect(stale.body.error.message).toMatch(/modified by someone else/);
    });

    it("serialises concurrent transitions with row locks (exactly one wins)", async () => {
      const id = (await newRequest(client)).body.request.id;
      const results = await Promise.all(
        Array.from({ length: 6 }, () =>
          admin.post(`/api/requests/${id}/transitions`, { action: "triage", assigneeId: analyst.user.id })),
      );
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(5);
      const events = (await admin.get(`/api/requests/${id}`)).body.events;
      expect(events.filter((e) => e.action === "triage")).toHaveLength(1);
    });

    it("lets the owner cancel before triage only", async () => {
      const id = (await newRequest(client)).body.request.id;
      expect((await client2.post(`/api/requests/${id}/transitions`, { action: "cancel" })).status).toBe(404);
      expect((await client.post(`/api/requests/${id}/transitions`, { action: "cancel" })).body.request.status)
        .toBe("CANCELLED");
    });
  });

  // ---------------------------------------------------------------- validation & docs
  describe("validation and API contract", () => {
    it("returns field-level validation errors", async () => {
      const res = await client.post("/api/requests", { title: "x", category: "astrology" });
      expect(res.status).toBe(400);
      const fields = res.body.error.details.map((d) => d.field).sort();
      expect(fields).toEqual(["category", "description", "title"]);
    });

    it("rejects malformed JSON, ids and cursors", async () => {
      const bad = await ctx.api.post("/api/auth/login").set("Content-Type", "application/json").send("{oops");
      expect(bad.status).toBe(400);
      expect((await admin.get("/api/requests/not-a-uuid")).status).toBe(400);
      expect((await admin.get("/api/requests?cursor=zzz")).status).toBe(400);
      expect((await admin.get("/api/requests?status=DONE")).status).toBe(400);
    });

    it("serves a valid OpenAPI 3 document and Swagger UI", async () => {
      await expect(SwaggerParser.validate(structuredClone(openapiSpec))).resolves.toBeTruthy();
      expect((await ctx.api.get("/api/docs/")).status).toBe(200);
      expect((await ctx.api.get("/api/health")).body).toEqual({ status: "ok" });
    });

    it("returns stage counts for the dashboard", async () => {
      const stats = (await admin.get("/api/requests/stats")).body.stats;
      expect(stats.submitted).toBeGreaterThan(0);
      expect(stats.delivered).toBeGreaterThan(0);
      expect(typeof stats.avg_hours_to_deliver).toBe("number");
    });

    it("filters by text search and escapes LIKE wildcards", async () => {
      const hits = (await admin.get("/api/requests?q=kubernetes")).body.items;
      expect(hits.map((r) => r.title)).toEqual(["Pricing benchmarks for managed Kubernetes"]);
      expect((await admin.get("/api/requests?q=%25")).body.items).toEqual([]);
    });
  });

  // ---------------------------------------------------------------- pagination at scale
  describe("keyset pagination on a large dataset", () => {
    beforeAll(() => seedLarge(ctx.pool, 5000), 60_000);

    it("walks every row exactly once with no duplicates or gaps", async () => {
      const { rows } = await ctx.pool.query(
        "SELECT count(*)::int AS n FROM research_requests WHERE status = 'SUBMITTED'");
      const seen = new Set();
      let cursor = null;
      let pages = 0;
      do {
        const url = `/api/requests?status=SUBMITTED&limit=100${cursor ? `&cursor=${cursor}` : ""}`;
        const res = await admin.get(url);
        res.body.items.forEach((r) => seen.add(r.id));
        cursor = res.body.nextCursor;
        pages++;
      } while (cursor);
      expect(seen.size).toBe(rows[0].n);
      expect(pages).toBe(Math.ceil(rows[0].n / 100));
    });

    it("stays stable when new rows are inserted while paging", async () => {
      const first = (await admin.get("/api/requests?limit=50")).body;
      await newRequest(client, "Inserted while someone is paging");
      const second = (await admin.get(`/api/requests?limit=50&cursor=${first.nextCursor}`)).body;
      const ids = new Set(first.items.map((r) => r.id));
      expect(second.items.some((r) => ids.has(r.id))).toBe(false);
    });

    it("uses an index range scan instead of sorting the table", async () => {
      const explain = async (clientId) => {
        const { rows } = await ctx.pool.query(
          `EXPLAIN SELECT id FROM research_requests
           WHERE client_id = $1 AND (created_at, id) < (now(), gen_random_uuid())
           ORDER BY created_at DESC, id DESC LIMIT 20`, [clientId]);
        return rows.map((r) => r["QUERY PLAN"]).join("\n");
      };
      // A client owning ~half the table: walking the global index and filtering is cheapest.
      expect(await explain(client.user.id)).not.toMatch(/Sort/);
      // A small client: Postgres seeks straight into the (client_id, created_at, id) index.
      const small = await ctx.pool.query("SELECT id FROM users WHERE email = 'new.user@example.com'");
      const plan = await explain(small.rows[0].id);
      expect(plan).toMatch(/rr_client_keyset_idx/);
      expect(plan).not.toMatch(/Sort/);
    });
  });
});
