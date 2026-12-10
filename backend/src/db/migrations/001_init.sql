-- Research Request & Delivery Portal - initial schema

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE users (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email          TEXT        NOT NULL,
    name           TEXT        NOT NULL,
    password_hash  TEXT        NOT NULL,
    role           TEXT        NOT NULL CHECK (role IN ('client', 'analyst', 'admin')),
    organization   TEXT,
    is_active      BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_uq ON users (lower(email));
CREATE INDEX users_role_idx ON users (role) WHERE is_active;

CREATE TABLE research_requests (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference     TEXT        NOT NULL UNIQUE,          -- human-friendly id, e.g. RR-000123
    title         TEXT        NOT NULL CHECK (char_length(title) BETWEEN 5 AND 200),
    description   TEXT        NOT NULL,
    category      TEXT        NOT NULL CHECK (category IN (
                    'market_analysis', 'vendor_evaluation', 'technology_trend', 'competitive_landscape')),
    priority      TEXT        NOT NULL DEFAULT 'normal'
                    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    status        TEXT        NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN (
                    'SUBMITTED', 'TRIAGED', 'IN_PROGRESS', 'DELIVERED', 'REJECTED', 'CANCELLED')),
    client_id     UUID        NOT NULL REFERENCES users (id),
    assignee_id   UUID        REFERENCES users (id),
    due_date      DATE,
    version       INT         NOT NULL DEFAULT 1,      -- optimistic concurrency control
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    delivered_at  TIMESTAMPTZ,
    CONSTRAINT assignee_required CHECK (
        status IN ('SUBMITTED', 'REJECTED', 'CANCELLED') OR assignee_id IS NOT NULL)
);

CREATE SEQUENCE research_request_ref_seq;

-- Indexes match the access patterns of the list endpoint. Every list query sorts by
-- (created_at DESC, id DESC) and pages with a keyset predicate on the same columns,
-- so each of these supports an index-only range scan with no sort step.
CREATE INDEX rr_all_keyset_idx      ON research_requests (created_at DESC, id DESC);
CREATE INDEX rr_client_keyset_idx   ON research_requests (client_id, created_at DESC, id DESC);
CREATE INDEX rr_assignee_keyset_idx ON research_requests (assignee_id, created_at DESC, id DESC);
CREATE INDEX rr_status_keyset_idx   ON research_requests (status, created_at DESC, id DESC);
-- Triage queue is the hottest analyst query: a small partial index.
CREATE INDEX rr_triage_queue_idx    ON research_requests (created_at DESC, id DESC)
    WHERE status = 'SUBMITTED';
-- Fuzzy title search (ILIKE '%term%') via trigram GIN index.
CREATE INDEX rr_title_trgm_idx      ON research_requests USING GIN (title gin_trgm_ops);

CREATE TABLE request_events (
    id           BIGSERIAL PRIMARY KEY,
    request_id   UUID        NOT NULL REFERENCES research_requests (id) ON DELETE CASCADE,
    actor_id     UUID        NOT NULL REFERENCES users (id),
    action       TEXT        NOT NULL,
    from_status  TEXT,
    to_status    TEXT        NOT NULL,
    note         TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX request_events_request_idx ON request_events (request_id, id);

CREATE TABLE request_comments (
    id          BIGSERIAL PRIMARY KEY,
    request_id  UUID        NOT NULL REFERENCES research_requests (id) ON DELETE CASCADE,
    author_id   UUID        NOT NULL REFERENCES users (id),
    body        TEXT        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
    internal    BOOLEAN     NOT NULL DEFAULT FALSE,     -- analyst/admin-only notes
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX request_comments_request_idx ON request_comments (request_id, id);

CREATE TABLE deliverables (
    id          BIGSERIAL PRIMARY KEY,
    request_id  UUID        NOT NULL REFERENCES research_requests (id) ON DELETE CASCADE,
    version     INT         NOT NULL,
    title       TEXT        NOT NULL,
    summary     TEXT        NOT NULL,
    content     TEXT        NOT NULL,
    created_by  UUID        NOT NULL REFERENCES users (id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (request_id, version)
);
