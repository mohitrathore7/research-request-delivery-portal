const PUBLIC_COLUMNS = "id, email, name, role, organization, is_active, created_at";

export function usersRepo(pool) {
  return {
    async create({ email, name, passwordHash, role, organization }) {
      const { rows } = await pool.query(
        `INSERT INTO users (email, name, password_hash, role, organization)
         VALUES ($1, $2, $3, $4, $5) RETURNING ${PUBLIC_COLUMNS}`,
        [email.trim().toLowerCase(), name, passwordHash, role, organization ?? null],
      );
      return rows[0];
    },

    async findByEmailWithHash(email) {
      const { rows } = await pool.query(
        `SELECT ${PUBLIC_COLUMNS}, password_hash FROM users WHERE lower(email) = lower($1)`,
        [email.trim()],
      );
      return rows[0] ?? null;
    },

    async findById(id) {
      const { rows } = await pool.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1`, [id]);
      return rows[0] ?? null;
    },

    async list({ role } = {}) {
      const { rows } = await pool.query(
        `SELECT ${PUBLIC_COLUMNS} FROM users WHERE ($1::text IS NULL OR role = $1)
         ORDER BY role, name`,
        [role ?? null],
      );
      return rows;
    },

    /** Analysts with their current open workload - used by the triage screen. */
    async analystsWithWorkload() {
      const { rows } = await pool.query(
        `SELECT u.id, u.name, u.email,
                count(r.id) FILTER (WHERE r.status IN ('TRIAGED', 'IN_PROGRESS')) AS open_requests
         FROM users u
         LEFT JOIN research_requests r ON r.assignee_id = u.id
         WHERE u.role = 'analyst' AND u.is_active
         GROUP BY u.id ORDER BY open_requests, u.name`,
      );
      return rows;
    },

    async update(id, { role, isActive }) {
      const { rows } = await pool.query(
        `UPDATE users SET role = coalesce($2, role), is_active = coalesce($3, is_active)
         WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`,
        [id, role ?? null, isActive ?? null],
      );
      return rows[0] ?? null;
    },
  };
}
