// Seed demo data.  npm run seed            -> demo users + ~20 requests in every stage
//                  npm run seed:large      -> also 50,000 extra requests for pagination benchmarks
import { fileURLToPath } from "node:url";
import { hashPassword } from "../auth/tokens.js";
import { checkTransition } from "../domain/workflow.js";
import { loadConfig } from "../config.js";
import { requestsRepo } from "../repositories/requests.js";
import { usersRepo } from "../repositories/users.js";
import { migrate } from "./migrate.js";
import { createPool } from "./pool.js";

export const DEMO_PASSWORD = "Password123!";

const DEMO_USERS = [
  { email: "admin@demo.com", name: "Asha Admin", role: "admin", organization: "Research Ops" },
  { email: "analyst@demo.com", name: "Arjun Analyst", role: "analyst", organization: "Research" },
  { email: "analyst2@demo.com", name: "Meera Iyer", role: "analyst", organization: "Research" },
  { email: "client@demo.com", name: "Chris Client", role: "client", organization: "Acme Bank" },
  { email: "client2@demo.com", name: "Dana Kapoor", role: "client", organization: "Globex Retail" },
];

const TOPICS = [
  ["Cloud data warehouse vendor comparison for 2027", "vendor_evaluation"],
  ["Generative AI adoption in retail banking", "technology_trend"],
  ["Market size of serverless platforms in APAC", "market_analysis"],
  ["Competitive landscape: observability tooling", "competitive_landscape"],
  ["Evaluate CRM platforms for a 500-seat sales team", "vendor_evaluation"],
  ["Zero-trust networking maturity across enterprises", "technology_trend"],
  ["Pricing benchmarks for managed Kubernetes", "market_analysis"],
  ["Top 5 low-code platforms: strengths and risks", "competitive_landscape"],
  ["Impact of EU AI Act on vendor selection", "technology_trend"],
  ["Customer data platform shortlist for retail", "vendor_evaluation"],
  ["Edge computing spend forecast 2026-2030", "market_analysis"],
  ["Who leads in AI-assisted software development tools?", "competitive_landscape"],
];

// Final stage for each seeded request, so the demo shows every column of the workflow.
const PLAN = ["SUBMITTED", "SUBMITTED", "SUBMITTED", "TRIAGED", "TRIAGED", "IN_PROGRESS",
  "IN_PROGRESS", "IN_PROGRESS", "DELIVERED", "DELIVERED", "REJECTED", "CANCELLED"];

async function upsertUsers(pool, users, rounds) {
  const hash = await hashPassword(DEMO_PASSWORD, rounds);
  const out = {};
  for (const u of DEMO_USERS) {
    const existing = await users.findByEmailWithHash(u.email);
    out[u.email] = existing ?? (await users.create({ ...u, passwordHash: hash }));
  }
  return out;
}

async function move(requests, id, actor, action, input = {}) {
  await requests.transition(id, actor, {
    action,
    input,
    check: (cur) => checkTransition(action, cur, actor, input),
  });
}

export async function seedDemo(pool, { bcryptRounds = 10 } = {}) {
  const users = usersRepo(pool);
  const requests = requestsRepo(pool);
  const u = await upsertUsers(pool, users, bcryptRounds);
  const { rows } = await pool.query("SELECT count(*) AS n FROM research_requests");
  if (rows[0].n > 0) return { users: u, created: 0 };

  const admin = u["admin@demo.com"];
  const analysts = [u["analyst@demo.com"], u["analyst2@demo.com"]];
  const clients = [u["client@demo.com"], u["client2@demo.com"]];

  for (let i = 0; i < TOPICS.length; i++) {
    const [title, category] = TOPICS[i];
    const client = clients[i % 2];
    const analyst = analysts[i % 2];
    const target = PLAN[i];
    const req = await requests.create(client, {
      title,
      category,
      priority: ["normal", "high", "low", "urgent"][i % 4],
      description:
        `${client.organization} needs an evidence-based view on "${title}". ` +
        "Please include key vendors, risks, and a recommendation we can take to our steering committee.",
      dueDate: new Date(Date.now() + (i - 3) * 86_400_000 * 3).toISOString().slice(0, 10),
    });

    if (target === "REJECTED") {
      await move(requests, req.id, admin, "reject", { note: "Out of scope for the current subscription tier." });
    } else if (target === "CANCELLED") {
      await move(requests, req.id, client, "cancel", { note: "Priorities changed." });
    } else if (target !== "SUBMITTED") {
      await move(requests, req.id, admin, "triage", { assigneeId: analyst.id, note: "Routed to domain expert." });
      if (target !== "TRIAGED") {
        await move(requests, req.id, analyst, "start");
        await requests.addComment(req.id, analyst, { body: "Interviewing three vendors this week.", internal: true });
        await requests.addComment(req.id, client, { body: "Please focus on EU data residency.", internal: false });
      }
      if (target === "DELIVERED") {
        await move(requests, req.id, analyst, "deliver", {
          deliverable: {
            title: `Research brief: ${title}`,
            summary: "Three vendors meet the core requirements; one leads on cost and EU residency.",
            content:
              "## Key findings\n\n1. The market is consolidating around three platforms.\n" +
              "2. Total cost of ownership differs by up to 35% over three years.\n" +
              "3. EU data residency is fully supported by two of three vendors.\n\n" +
              "## Recommendation\n\nShortlist vendors A and B and run a four-week proof of concept.",
          },
        });
      }
    }
  }
  return { users: u, created: TOPICS.length };
}

/** Bulk-insert N requests with set-based SQL (fast) for pagination benchmarks. */
export async function seedLarge(pool, n) {
  await pool.query(
    `INSERT INTO research_requests
       (reference, title, description, category, priority, status, client_id, assignee_id, created_at)
     SELECT 'RR-' || lpad(nextval('research_request_ref_seq')::text, 6, '0'),
            'Bulk request ' || g,
            'Generated for pagination benchmarks - request number ' || g,
            (ARRAY['market_analysis','vendor_evaluation','technology_trend','competitive_landscape'])[1 + g % 4],
            (ARRAY['low','normal','high','urgent'])[1 + g % 4],
            CASE WHEN g % 3 = 0 THEN 'SUBMITTED' ELSE 'IN_PROGRESS' END,
            (SELECT id FROM users WHERE role = 'client' ORDER BY email LIMIT 1 OFFSET g % 2),
            CASE WHEN g % 3 = 0 THEN NULL
                 ELSE (SELECT id FROM users WHERE role = 'analyst' ORDER BY email LIMIT 1 OFFSET g % 2) END,
            now() - (g || ' minutes')::interval
     FROM generate_series(1, $1) AS g`,
    [n],
  );
  await pool.query("ANALYZE research_requests");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = loadConfig();
  await migrate(config.databaseUrl);
  const pool = createPool(config.databaseUrl);
  const { created } = await seedDemo(pool, { bcryptRounds: config.bcryptRounds });
  console.log(`demo users ready (password: ${DEMO_PASSWORD}); ${created} requests created`);
  const largeIdx = process.argv.indexOf("--large");
  if (largeIdx !== -1) {
    const n = Number(process.argv[largeIdx + 1] ?? 50_000);
    await seedLarge(pool, n);
    console.log(`inserted ${n} bulk requests`);
  }
  await pool.end();
}
