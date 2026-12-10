import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { migrate } from "./db/migrate.js";
import { createPool } from "./db/pool.js";

const config = loadConfig();
if (process.env.RUN_MIGRATIONS !== "false") await migrate(config.databaseUrl);

const pool = createPool(config.databaseUrl);
const app = createApp({ config, pool });
const server = app.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port}  (docs: /api/docs)`);
});

// Graceful shutdown: finish in-flight requests, then close DB connections.
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
