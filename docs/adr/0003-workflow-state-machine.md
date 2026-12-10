# ADR 0003 – Explicit workflow state machine with transactional transitions

**Status:** Accepted

## Context
Status changes have rules: who may act, from which status, and which inputs are required.
Spreading these rules across route handlers leads to inconsistent checks, and to a UI that
shows buttons the API will reject.

## Decision
- One declarative table, `TRANSITIONS` in `src/domain/workflow.js`, defines each action:
  `from` statuses, `to` status, allowed roles, an ownership guard and required inputs.
- `checkTransition()` is a pure function, so every rule is unit-tested without a database.
- `availableActions()` derives the actions for the current user. The UI renders exactly
  these, so the frontend never duplicates business rules.
- A single endpoint, `POST /requests/:id/transitions`, applies changes in one transaction:
  `SELECT … FOR UPDATE`, check the rules against the *locked* row, update, append an
  audit event, and store a deliverable if there is one.
- `version` is incremented on every change. Clients may send `expectedVersion` for
  optimistic locking.

## Consequences
- Adding a stage means adding one entry to the table plus a test.
- Concurrent clicks are serialised: exactly one wins and the others get `409`.
- The audit trail is complete by construction, because every change goes through this path.
