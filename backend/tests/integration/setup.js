// Shared helpers for integration tests (require TEST_DATABASE_URL).
import request from "supertest";
import { createApp } from "../../src/app.js";
import { loadConfig } from "../../src/config.js";
import { migrate } from "../../src/db/migrate.js";
import { createPool } from "../../src/db/pool.js";
import { DEMO_PASSWORD, seedDemo } from "../../src/db/seed.js";

export const DB_URL = process.env.TEST_DATABASE_URL;
export const hasDb = Boolean(DB_URL);

export async function bootstrap({ seed = false } = {}) {
  const config = loadConfig({
    nodeEnv: "test",
    databaseUrl: DB_URL,
    jwtSecret: "integration-secret-integration-secret",
    bcryptRounds: 4,
    logLevel: "silent",
    loginRateLimit: 1000,
  });
  const pool = createPool(DB_URL);
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await migrate(DB_URL);
  if (seed) await seedDemo(pool, { bcryptRounds: 4 });
  const app = createApp({ config, pool });
  const api = request(app);

  async function login(email, password = DEMO_PASSWORD) {
    const res = await api.post("/api/auth/login").send({ email, password });
    if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status}`);
    const auth = { Authorization: `Bearer ${res.body.token}` };
    return {
      user: res.body.user,
      get: (url) => api.get(url).set(auth),
      post: (url, body) => api.post(url).set(auth).send(body),
      patch: (url, body) => api.patch(url).set(auth).send(body),
    };
  }

  return { api, pool, config, login };
}
