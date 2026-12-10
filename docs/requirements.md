# Requirements

## Problem

Research requests arrived by e-mail. Nobody could see who owned a request, whether it was
late, or what had been delivered. Clients chased analysts for status updates.

## Personas

| Persona | Goal |
|---|---|
| **Client** (e.g. a bank's IT strategy lead) | Ask a research question and get a trustworthy answer by a date |
| **Analyst** | See a clear queue, own requests and deliver without e-mail back-and-forth |
| **Admin** (research operations) | Balance workload, keep SLAs and manage access |

## User stories

Each acceptance criterion is covered by an automated test (file in brackets).

### Epic 1 – Submission

**US-1** As a client, I want to submit a research request so that an analyst can work on it.
- [x] Title (5–200 characters), description (20+), category, priority and an optional due date are required or validated, with field-level errors *(api.test.js – validation)*
- [x] The request gets a human-readable reference such as `RR-000123`
- [x] Only clients can submit *(api.test.js – RBAC)*

**US-2** As a client, I want to cancel a request before it is triaged.
- [x] Only the owner (or an admin) can cancel, and only in `SUBMITTED` *(workflow.test.js, api.test.js)*

### Epic 2 – Triage

**US-3** As an analyst, I want a triage queue of new requests so that nothing is missed.
- [x] Analysts see all `SUBMITTED` requests plus their own assignments, and nothing else *(api.test.js)*

**US-4** As an analyst or admin, I want to assign a request, set its priority and due date, or reject it with a reason.
- [x] The assignee must be an active analyst *(api.test.js – enforces who may act)*
- [x] Rejecting requires a note *(workflow.test.js)*
- [x] The analyst picker shows each analyst's open workload

**US-5** As an admin, I want to reassign work when an analyst is overloaded or away.

### Epic 3 – Processing

**US-6** As the assigned analyst, I want to start research and keep internal notes.
- [x] Only the assignee can start *(workflow.test.js)*
- [x] Internal notes are never visible to clients, and clients cannot create them *(api.test.js)*

### Epic 4 – Delivery

**US-7** As the assigned analyst, I want to publish a deliverable (title, executive summary, full content).

**US-8** As a client, I want to request a revision when the deliverable misses something.
- [x] A revision moves the request back to `IN_PROGRESS`; the next delivery is v2 and v1 is kept *(api.test.js)*

### Epic 5 – Platform

**US-9** As any user, I want to sign in securely.
- [x] JWT with expiry; tampered or `alg:none` tokens are rejected *(auth.test.js)*
- [x] Login is rate-limited; the error is identical for an unknown e-mail and a wrong password

**US-10** As an admin, I want to manage users and roles.
- [x] Admins cannot demote or deactivate themselves; deactivated users cannot log in

**US-11** As any user, I want lists to stay fast as data grows.
- [x] Keyset pagination: no duplicates or gaps while new rows arrive; the query plan uses an index with no sort *(api.test.js)*

**US-12** As two admins acting at the same time, we must not overwrite each other's changes.
- [x] Row lock plus `expectedVersion`: exactly one concurrent transition wins and the rest get `409` *(api.test.js)*

## Non-functional requirements

- p95 list latency under 50 ms with 50k requests (measured: under 1 ms per query, see README benchmark)
- No secrets in the repository; the JWT secret must be 32+ characters in production (startup check)
- The API is documented with OpenAPI 3; the spec is validated in CI
- Deployable as one Docker image; health endpoint for orchestration

## Out of scope (backlog)

- Refresh tokens and token revocation list
- File attachments on deliverables (S3 presigned uploads)
- E-mail notifications on status changes
- SLA dashboard per analyst
