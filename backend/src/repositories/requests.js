import { withTransaction } from "../db/pool.js";
import { decodeCursor, encodeCursor } from "../lib/cursor.js";
import { conflict, notFound } from "../lib/errors.js";

const COLUMNS = `
  r.id, r.reference, r.title, r.description, r.category, r.priority, r.status,
  r.client_id, c.name AS client_name, c.organization AS client_organization,
  r.assignee_id, a.name AS assignee_name,
  r.due_date, r.version, r.created_at, r.updated_at, r.delivered_at`;

const FROM = `
  FROM research_requests r
  JOIN users c ON c.id = r.client_id
  LEFT JOIN users a ON a.id = r.assignee_id`;

/**
 * Row-level visibility (authorization in the query itself):
 *   client  -> only their own requests
 *   analyst -> requests assigned to them + the shared triage queue (SUBMITTED)
 *   admin   -> everything
 */
export function visibilityClause(user, params) {
  if (user.role === "admin") return "TRUE";
  params.push(user.id);
  const p = `$${params.length}`;
  if (user.role === "client") return `r.client_id = ${p}`;
  return `(r.assignee_id = ${p} OR r.status = 'SUBMITTED')`;
}

export function requestsRepo(pool) {
  return {
    async create(client, { title, description, category, priority, dueDate }) {
      const { rows } = await pool.query(
        `WITH ins AS (
           INSERT INTO research_requests
             (reference, title, description, category, priority, due_date, client_id)
           VALUES ('RR-' || lpad(nextval('research_request_ref_seq')::text, 6, '0'),
                   $1, $2, $3, $4, $5, $6)
           RETURNING id
         ), ev AS (
           INSERT INTO request_events (request_id, actor_id, action, from_status, to_status)
           SELECT id, $6, 'submit', NULL, 'SUBMITTED' FROM ins
         )
         SELECT id FROM ins`,
        [title, description, category, priority ?? "normal", dueDate ?? null, client.id],
      );
      return this.getVisible(rows[0].id, client);
    },

    /** Returns the request if `user` may see it, otherwise null (callers answer 404). */
    async getVisible(id, user) {
      const params = [id];
      const vis = visibilityClause(user, params);
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} ${FROM} WHERE r.id = $1 AND ${vis}`,
        params,
      );
      return rows[0] ?? null;
    },

    /**
     * Keyset ("seek") pagination ordered by (created_at DESC, id DESC).
     * Unlike OFFSET, the cost does not grow with page depth and rows inserted while the
     * user pages never cause duplicates or gaps.
     */
    async list(user, { status, priority, category, assignee, q, cursor, limit }) {
      const params = [];
      const where = [visibilityClause(user, params)];
      const add = (sql, value) => {
        params.push(value);
        where.push(sql.replace("?", `$${params.length}`));
      };
      if (status) add("r.status = ANY(?)", status.split(","));
      if (priority) add("r.priority = ?", priority);
      if (category) add("r.category = ?", category);
      if (assignee === "me") add("r.assignee_id = ?", user.id);
      else if (assignee === "unassigned") where.push("r.assignee_id IS NULL");
      if (q) {
        params.push(`%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`); // escape LIKE wildcards
        where.push(`(r.title ILIKE $${params.length} OR r.reference ILIKE $${params.length})`);
      }
      if (cursor) {
        const c = decodeCursor(cursor);
        params.push(c.createdAt, c.id);
        where.push(`(r.created_at, r.id) < ($${params.length - 1}, $${params.length})`);
      }
      params.push(limit + 1);
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} ${FROM}
         WHERE ${where.join(" AND ")}
         ORDER BY r.created_at DESC, r.id DESC
         LIMIT $${params.length}`,
        params,
      );
      const hasMore = rows.length > limit;
      const items = hasMore ? rows.slice(0, limit) : rows;
      return { items, nextCursor: hasMore ? encodeCursor(items.at(-1)) : null };
    },

    async timeline(id) {
      const [events, deliverables] = await Promise.all([
        pool.query(
          `SELECT e.id, e.action, e.from_status, e.to_status, e.note, e.created_at,
                  u.name AS actor_name, u.role AS actor_role
           FROM request_events e JOIN users u ON u.id = e.actor_id
           WHERE e.request_id = $1 ORDER BY e.id`,
          [id],
        ),
        pool.query(
          `SELECT d.id, d.version, d.title, d.summary, d.content, d.created_at,
                  u.name AS author_name
           FROM deliverables d JOIN users u ON u.id = d.created_by
           WHERE d.request_id = $1 ORDER BY d.version DESC`,
          [id],
        ),
      ]);
      return { events: events.rows, deliverables: deliverables.rows };
    },

    async comments(id, { includeInternal }) {
      const { rows } = await pool.query(
        `SELECT cm.id, cm.body, cm.internal, cm.created_at,
                u.name AS author_name, u.role AS author_role
         FROM request_comments cm JOIN users u ON u.id = cm.author_id
         WHERE cm.request_id = $1 AND ($2 OR NOT cm.internal)
         ORDER BY cm.id`,
        [id, includeInternal],
      );
      return rows;
    },

    async addComment(id, author, { body, internal }) {
      const { rows } = await pool.query(
        `INSERT INTO request_comments (request_id, author_id, body, internal)
         VALUES ($1, $2, $3, $4) RETURNING id, body, internal, created_at`,
        [id, author.id, body, internal],
      );
      return { ...rows[0], author_name: author.name, author_role: author.role };
    },

    /**
     * Apply a workflow transition atomically.
     * `check(currentRow)` runs the business rules against the *locked* row, so two
     * analysts clicking "start" at the same time cannot both succeed.
     */
    async transition(id, actor, { action, check, expectedVersion, input }) {
      return withTransaction(pool, async (tx) => {
        const { rows } = await tx.query(
          "SELECT * FROM research_requests WHERE id = $1 FOR UPDATE",
          [id],
        );
        const current = rows[0];
        if (!current) throw notFound("request not found");
        if (expectedVersion !== undefined && expectedVersion !== current.version) {
          throw conflict(
            `request was modified by someone else (version ${current.version}, ` +
              `you had ${expectedVersion}) - reload and try again`,
          );
        }
        const t = check(current);

        if (input.assigneeId) {
          const { rows: a } = await tx.query(
            "SELECT 1 FROM users WHERE id = $1 AND role = 'analyst' AND is_active",
            [input.assigneeId],
          );
          if (!a.length) throw conflict("assignee must be an active analyst");
        }

        const assignee = input.assigneeId ?? current.assignee_id;
        await tx.query(
          `UPDATE research_requests SET
             status = $2,
             assignee_id = $3,
             priority = coalesce($4, priority),
             due_date = coalesce($5, due_date),
             delivered_at = CASE WHEN $2 = 'DELIVERED' THEN now() ELSE delivered_at END,
             version = version + 1,
             updated_at = now()
           WHERE id = $1`,
          [id, t.to, assignee, input.priority ?? null, input.dueDate ?? null],
        );
        await tx.query(
          `INSERT INTO request_events (request_id, actor_id, action, from_status, to_status, note)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, actor.id, action, current.status, t.to, input.note ?? null],
        );
        if (input.deliverable) {
          const d = input.deliverable;
          await tx.query(
            `INSERT INTO deliverables (request_id, version, title, summary, content, created_by)
             SELECT $1, coalesce(max(version), 0) + 1, $2, $3, $4, $5
             FROM deliverables WHERE request_id = $1`,
            [id, d.title, d.summary, d.content, actor.id],
          );
        }
      });
    },

    async stats(user) {
      const params = [];
      const vis = visibilityClause(user, params);
      const { rows } = await pool.query(
        `SELECT
           count(*) FILTER (WHERE status = 'SUBMITTED')   AS submitted,
           count(*) FILTER (WHERE status = 'TRIAGED')     AS triaged,
           count(*) FILTER (WHERE status = 'IN_PROGRESS') AS in_progress,
           count(*) FILTER (WHERE status = 'DELIVERED')   AS delivered,
           count(*) FILTER (WHERE status IN ('TRIAGED', 'IN_PROGRESS')
                            AND due_date < current_date)  AS overdue,
           round(avg(extract(epoch FROM delivered_at - created_at) / 3600)
                 FILTER (WHERE delivered_at IS NOT NULL)::numeric, 1)::float AS avg_hours_to_deliver
         FROM research_requests r WHERE ${vis}`,
        params,
      );
      return rows[0];
    },
  };
}
