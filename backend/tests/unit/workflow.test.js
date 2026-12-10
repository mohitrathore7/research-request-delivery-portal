import { describe, expect, it } from "vitest";
import { availableActions, checkTransition, TRANSITIONS } from "../../src/domain/workflow.js";

const client = { id: "c1", role: "client" };
const otherClient = { id: "c2", role: "client" };
const analyst = { id: "a1", role: "analyst" };
const otherAnalyst = { id: "a2", role: "analyst" };
const admin = { id: "x1", role: "admin" };

const req = (status, extra = {}) => ({ status, client_id: "c1", assignee_id: "a1", ...extra });

describe("workflow transitions", () => {
  it("follows the happy path submission -> triage -> processing -> delivery", () => {
    expect(checkTransition("triage", req("SUBMITTED"), admin, { assigneeId: "a1" }).to).toBe("TRIAGED");
    expect(checkTransition("start", req("TRIAGED"), analyst).to).toBe("IN_PROGRESS");
    expect(
      checkTransition("deliver", req("IN_PROGRESS"), analyst, { deliverable: { title: "x" } }).to,
    ).toBe("DELIVERED");
  });

  it.each([
    ["triage", req("SUBMITTED"), client, { assigneeId: "a1" }, 403],
    ["start", req("TRIAGED"), otherAnalyst, {}, 403], // not the assignee
    ["start", req("TRIAGED"), admin, {}, 403], // admins oversee, analysts research
    ["cancel", req("SUBMITTED"), otherClient, {}, 403], // not the owner
    ["request_revision", req("DELIVERED"), otherClient, { note: "x" }, 403],
    ["reassign", req("TRIAGED"), analyst, { assigneeId: "a2" }, 403],
  ])("rejects %s by an unauthorised user", (action, r, user, input, status) => {
    expect(() => checkTransition(action, r, user, input)).toThrowError(
      expect.objectContaining({ status }),
    );
  });

  it.each([
    ["start", req("SUBMITTED"), analyst],
    ["deliver", req("TRIAGED"), analyst],
    ["cancel", req("IN_PROGRESS"), client],
    ["triage", req("DELIVERED"), admin],
  ])("rejects %s from the wrong status with 409", (action, r, user) => {
    expect(() =>
      checkTransition(action, r, user, { assigneeId: "a1", deliverable: {}, note: "n" }),
    ).toThrowError(expect.objectContaining({ status: 409, code: "invalid_transition" }));
  });

  it.each([
    ["triage", req("SUBMITTED"), admin, {}, "assigneeId"],
    ["reject", req("SUBMITTED"), analyst, { note: "   " }, "note"],
    ["deliver", req("IN_PROGRESS"), analyst, {}, "deliverable"],
    ["request_revision", req("DELIVERED"), client, {}, "note"],
  ])("requires inputs for %s", (action, r, user, input, field) => {
    expect(() => checkTransition(action, r, user, input)).toThrowError(new RegExp(field));
  });

  it("rejects unknown actions", () => {
    expect(() => checkTransition("approve", req("SUBMITTED"), admin)).toThrowError(
      expect.objectContaining({ code: "unknown_action" }),
    );
  });

  it("supports the revision loop and admin reassignment", () => {
    expect(checkTransition("request_revision", req("DELIVERED"), client, { note: "more" }).to).toBe(
      "IN_PROGRESS",
    );
    expect(checkTransition("reassign", req("IN_PROGRESS"), admin, { assigneeId: "a2" }).to).toBe(
      "TRIAGED",
    );
  });

  it("every transition targets a valid status", () => {
    for (const t of Object.values(TRANSITIONS)) {
      expect(["TRIAGED", "IN_PROGRESS", "DELIVERED", "REJECTED", "CANCELLED"]).toContain(t.to);
    }
  });
});

describe("availableActions", () => {
  const names = (r, u) => availableActions(r, u).map((a) => a.action).sort();

  it("matches each role's view of each stage", () => {
    expect(names(req("SUBMITTED", { assignee_id: null }), client)).toEqual(["cancel"]);
    expect(names(req("SUBMITTED", { assignee_id: null }), analyst)).toEqual(["reject", "triage"]);
    expect(names(req("SUBMITTED", { assignee_id: null }), admin)).toEqual(["cancel", "reject", "triage"]);
    expect(names(req("TRIAGED"), analyst)).toEqual(["start"]);
    expect(names(req("TRIAGED"), otherAnalyst)).toEqual([]);
    expect(names(req("IN_PROGRESS"), admin)).toEqual(["reassign"]);
    expect(names(req("DELIVERED"), client)).toEqual(["request_revision"]);
    expect(names(req("DELIVERED"), otherClient)).toEqual([]);
    expect(names(req("CANCELLED"), admin)).toEqual([]);
  });
});
