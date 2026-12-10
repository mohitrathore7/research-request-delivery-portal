// Compares OFFSET pagination with keyset pagination on a large table.
// Usage: npm run seed:large && npm run bench
import pg from "pg";
import { loadConfig } from "../src/config.js";

const pool = new pg.Pool({ connectionString: loadConfig().databaseUrl });

async function explain(sql, params) {
  const { rows } = await pool.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, params);
  const plan = rows[0]["QUERY PLAN"][0];
  return { ms: plan["Execution Time"], node: plan.Plan["Node Type"] };
}

const { rows: count } = await pool.query("SELECT count(*)::int AS n FROM research_requests");
console.log(`rows in research_requests: ${count[0].n}\n`);

const depths = [0, 1_000, 10_000, 40_000].filter((d) => d < count[0].n);
console.log("page depth | OFFSET ms | keyset ms");
console.log("-----------|-----------|----------");
for (const depth of depths) {
  const offset = await explain(
    "SELECT id, title FROM research_requests ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET $1",
    [depth],
  );
  // The cursor a client would hold after reading `depth` rows:
  const { rows } = await pool.query(
    "SELECT created_at, id FROM research_requests ORDER BY created_at DESC, id DESC LIMIT 1 OFFSET $1",
    [Math.max(depth - 1, 0)],
  );
  const keyset = await explain(
    `SELECT id, title FROM research_requests
     WHERE (created_at, id) < ($1, $2) ORDER BY created_at DESC, id DESC LIMIT 20`,
    [rows[0].created_at, rows[0].id],
  );
  console.log(
    `${String(depth).padStart(10)} | ${offset.ms.toFixed(2).padStart(9)} | ${keyset.ms.toFixed(2).padStart(8)}`,
  );
}
await pool.end();
