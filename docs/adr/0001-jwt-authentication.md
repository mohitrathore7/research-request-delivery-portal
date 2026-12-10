# ADR 0001 – Stateless JWT authentication with role claims

**Status:** Accepted

## Context
The API is consumed by a single-page app and, later, by integrations. We need
authentication that works without server-side sessions and lets every endpoint check the
caller's role cheaply.

## Decision
- On login the API issues an **HS256 JWT** (`sub` = user id, `role`, `name`, `iss`),
  valid for 1 hour by default.
- The verifier **pins the algorithm** (`algorithms: ["HS256"]`), so `alg: none` and
  algorithm-confusion attacks are rejected.
- Passwords are hashed with **bcrypt**. When an e-mail is unknown we still compare against
  a dummy hash, so response times don't reveal which e-mails exist.
- **Authorization happens in two layers:** `requireRole()` middleware for coarse checks,
  and row-level visibility in SQL plus workflow guards for fine-grained checks.

## Consequences
- No session store is needed, and API instances scale horizontally.
- A role change takes effect when the token expires (up to 1 h). We accept this. A future
  refresh-token and revocation design is in the backlog.
- The secret must be strong; the app refuses to start in production with a secret under
  32 characters.
