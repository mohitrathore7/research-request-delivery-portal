# Research Request & Delivery Portal

A full-stack workflow application where **clients** submit research requests, **analysts**
triage, research and deliver them, and **admins** oversee the pipeline and manage users.

Each request moves through 4 workflow stages:
**Submission → Triage → Processing → Delivery**. Every step is permission-checked, audited
and protected against concurrent edits.

![Client view of a delivered request](docs/client-delivered.png)

**Tech:** React · TypeScript · Node.js · Express · PostgreSQL · REST · JWT · OpenAPI/Swagger ·
Docker · Vitest · Supertest · GitHub Actions

---

## Features

| | |
|---|---|
| **4-stage workflow** | Explicit state machine (`src/domain/workflow.js`) with reject, cancel, revision loop and admin reassignment. The API returns the `availableActions` for the current user, so the UI only shows buttons that will succeed. |
| **3 roles, JWT auth** | `client`, `analyst`, `admin`. Short-lived HS256 tokens with a pinned algorithm, bcrypt hashes, login rate limiting, identical errors for unknown email vs wrong password (no user enumeration). Self-registration can only create clients. |
| **Row-level authorization** | Visibility is part of the SQL `WHERE` clause. Clients see only their requests; analysts see their assignments plus the triage queue; admins see everything. Requests you can't see return **404, not 403**, so their existence isn't leaked. Internal notes are hidden from clients. |
| **Concurrency safety** | Transitions run in a transaction with `SELECT … FOR UPDATE`. Six simultaneous "triage" clicks give exactly one success (tested). Optional `expectedVersion` gives optimistic locking: a stale edit gets `409` instead of overwriting someone's change. |
| **Keyset pagination** | `WHERE (created_at, id) < ($cursor)` on composite indexes that match each access pattern, plus a partial index for the triage queue and a trigram index for search. |
| **Audit trail + versioned deliverables** | Every transition is logged with actor, from/to status and note. Revisions create deliverable v2, v3 … |
| **API docs** | OpenAPI 3 spec served at **`/api/docs`** (Swagger UI). A test validates the spec. |

### Pagination benchmark (50,000 requests)

`npm run seed:large && npm run bench`

| page depth | `OFFSET` | keyset |
|---:|---:|---:|
| 0 | 0.06 ms | 0.07 ms |
| 1,000 | 0.24 ms | 0.03 ms |
| 10,000 | 2.10 ms | 0.03 ms |
| 40,000 | 8.50 ms | **0.03 ms** |

`OFFSET` reads and discards every skipped row, so it slows down linearly. Keyset seeks
straight into the index, so it costs the same on page 1 and page 2,000. It also never
shows duplicates or skips rows when new requests arrive while someone is paging (tested).

## Workflow

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED: client submits
    SUBMITTED --> TRIAGED: triage (analyst/admin)<br/>assign analyst, priority, due date
    SUBMITTED --> REJECTED: reject (analyst/admin)
    SUBMITTED --> CANCELLED: cancel (owner/admin)
    TRIAGED --> IN_PROGRESS: start (assigned analyst)
    IN_PROGRESS --> DELIVERED: deliver (assigned analyst)
    DELIVERED --> IN_PROGRESS: request_revision (owner)
    TRIAGED --> TRIAGED: reassign (admin)
    IN_PROGRESS --> TRIAGED: reassign (admin)
    DELIVERED --> [*]
    REJECTED --> [*]
    CANCELLED --> [*]
```

## Quick start (Docker)

```bash
docker compose up -d --build
docker compose run --rm seed       # demo users + sample requests
```

Open **http://localhost:3000** and click a demo account (all use password `Password123!`):

| Role | E-mail |
|---|---|
| Client | `client@demo.com` |
| Analyst | `analyst@demo.com` |
| Admin | `admin@demo.com` |

API docs: **http://localhost:3000/api/docs**

<details>
<summary>Run without Docker (for development)</summary>

Needs Node 20+ and PostgreSQL 14+.

```bash
# API
cd backend
npm install
cp ../.env.example .env            # edit DATABASE_URL
export $(cat .env | xargs)
npm run seed                       # runs migrations + demo data
npm run dev                        # http://localhost:3000

# Web (second terminal) - Vite proxies /api to :3000
cd frontend
npm install
npm run dev                        # http://localhost:5173
```
</details>

## Tests

```bash
cd backend
npm run test:unit                                   # workflow rules, JWT, middleware (no DB)
TEST_DATABASE_URL=postgresql://... npm test         # + 24 integration tests against PostgreSQL
cd ../frontend && npm test
```

The 59 tests cover:
- every workflow transition, role and guard
- JWT tampering (`alg: none`, a forged role, expired tokens)
- row-level visibility for each role
- hidden internal notes
- optimistic locking, and a race of 6 concurrent requests
- revision versioning
- complete and stable keyset pagination over 5,000 rows
- that the query plan uses the index with no sort
- field-level validation errors
- OpenAPI spec validity

CI runs all of it on every push, then builds the Docker image and smoke-tests it.

## Project structure

```
backend/
  src/
    domain/workflow.js        state machine - pure functions, fully unit-tested
    routes/                   auth, requests, users (validation with zod)
    repositories/             SQL: visibility rules, keyset pagination, transactional transitions
    middleware/               JWT authentication, role checks, validation, error mapping
    db/migrations/            schema + indexes
    db/seed.js                demo data (+ --large N for benchmarks)
    openapi.yaml              API contract (served by Swagger UI)
  tests/unit, tests/integration
  scripts/benchmark-pagination.js
frontend/                     React + TypeScript (Vite)
docs/
  requirements.md             user stories + acceptance criteria
  adr/                        architecture decision records
.github/                      CI, PR template, issue templates
Dockerfile                    multi-stage: builds UI, serves UI + API from one image
```

## How the team works

The project follows a lightweight Agile/Scrum process:

- [Requirements and user stories](docs/requirements.md), each with acceptance criteria that
  map to tests
- [Architecture decision records](docs/adr/) for JWT auth, keyset pagination and the workflow
  state machine
- Every change goes through a pull request: a [PR template](.github/pull_request_template.md)
  with a review checklist, green CI before merge, and
  [contribution guidelines](CONTRIBUTING.md)

## Screenshots

| Analyst queue | Triage |
|---|---|
| ![](docs/analyst-requests.png) | ![](docs/triage-form.png) |
| **Admin – users & roles** | **Swagger UI** |
| ![](docs/admin-users.png) | ![](docs/swagger.png) |
