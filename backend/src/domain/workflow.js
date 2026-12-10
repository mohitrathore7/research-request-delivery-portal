// Research request workflow: submission -> triage -> processing -> delivery.
//
//   SUBMITTED --triage--> TRIAGED --start--> IN_PROGRESS --deliver--> DELIVERED
//       |                    ^                    |  ^                     |
//       |--reject--> REJECTED|                    |  +--request_revision---+
//       |--cancel--> CANCELLED                    |
//                            +-----reassign-------+   (admin)
//
// Pure functions only - no I/O - so every rule is unit-testable.

import { AppError } from "../lib/errors.js";

export const STATUSES = ["SUBMITTED", "TRIAGED", "IN_PROGRESS", "DELIVERED", "REJECTED", "CANCELLED"];
export const TERMINAL = new Set(["DELIVERED", "REJECTED", "CANCELLED"]);

const isOwner = (user, req) => user.id === req.client_id;
const isAssignee = (user, req) => user.id === req.assignee_id;

export const TRANSITIONS = {
  triage: {
    from: ["SUBMITTED"],
    to: "TRIAGED",
    roles: ["analyst", "admin"],
    requires: ["assigneeId"],
    describe: "Assign an analyst, set priority and due date",
  },
  reject: {
    from: ["SUBMITTED"],
    to: "REJECTED",
    roles: ["analyst", "admin"],
    requires: ["note"],
    describe: "Decline the request with a reason",
  },
  cancel: {
    from: ["SUBMITTED"],
    to: "CANCELLED",
    roles: ["client", "admin"],
    guard: (user, req) => user.role === "admin" || isOwner(user, req),
    describe: "Withdraw the request before triage",
  },
  start: {
    from: ["TRIAGED"],
    to: "IN_PROGRESS",
    roles: ["analyst"],
    guard: isAssignee,
    describe: "Begin research",
  },
  deliver: {
    from: ["IN_PROGRESS"],
    to: "DELIVERED",
    roles: ["analyst"],
    guard: isAssignee,
    requires: ["deliverable"],
    describe: "Publish the research deliverable to the client",
  },
  request_revision: {
    from: ["DELIVERED"],
    to: "IN_PROGRESS",
    roles: ["client"],
    guard: isOwner,
    requires: ["note"],
    describe: "Ask the analyst for changes",
  },
  reassign: {
    from: ["TRIAGED", "IN_PROGRESS"],
    to: "TRIAGED",
    roles: ["admin"],
    requires: ["assigneeId"],
    describe: "Hand the request to another analyst",
  },
};

/**
 * Validate that `user` may perform `action` on `request` with `input`.
 * Returns the transition definition; throws AppError otherwise.
 */
export function checkTransition(action, request, user, input = {}) {
  const t = TRANSITIONS[action];
  if (!t) throw new AppError(400, "unknown_action", `unknown action '${action}'`);

  if (!t.roles.includes(user.role)) {
    throw new AppError(403, "forbidden", `role '${user.role}' cannot ${action} a request`);
  }
  if (!t.from.includes(request.status)) {
    throw new AppError(
      409,
      "invalid_transition",
      `cannot ${action} a request in status ${request.status} (allowed from: ${t.from.join(", ")})`,
    );
  }
  if (t.guard && !t.guard(user, request)) {
    throw new AppError(403, "forbidden", `only the ${guardSubject(t)} can ${action} this request`);
  }
  for (const field of t.requires ?? []) {
    const value = input[field];
    if (value === undefined || value === null || (typeof value === "string" && !value.trim())) {
      throw new AppError(400, "validation_error", `'${field}' is required to ${action}`);
    }
  }
  return t;
}

function guardSubject(t) {
  if (t.guard === isAssignee) return "assigned analyst";
  if (t.guard === isOwner) return "requesting client";
  return "owner or an admin";
}

/** Actions this user could take right now - drives which buttons the UI shows. */
export function availableActions(request, user) {
  return Object.entries(TRANSITIONS)
    .filter(([, t]) => t.from.includes(request.status))
    .filter(([, t]) => t.roles.includes(user.role))
    .filter(([, t]) => !t.guard || t.guard(user, request))
    .map(([name, t]) => ({ action: name, to: t.to, requires: t.requires ?? [], describe: t.describe }));
}
