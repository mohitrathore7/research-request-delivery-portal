import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import pino from "pino";
import pinoHttp from "pino-http";
import swaggerUi from "swagger-ui-express";
import YAML from "yaml";
import { authenticate } from "./middleware/auth.js";
import { errorHandler, notFoundHandler } from "./middleware/errors.js";
import { requestsRepo } from "./repositories/requests.js";
import { usersRepo } from "./repositories/users.js";
import { authRoutes } from "./routes/auth.js";
import { requestRoutes } from "./routes/requests.js";
import { userRoutes } from "./routes/users.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const openapiSpec = YAML.parse(readFileSync(path.join(here, "openapi.yaml"), "utf8"));

/** Build the Express app. Dependencies are injected so tests can use their own pool. */
export function createApp({ config, pool }) {
  const app = express();
  const logger = pino({ level: config.logLevel });
  const users = usersRepo(pool);
  const requests = requestsRepo(pool);

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: config.staticDir ? undefined : false,
    }),
  );
  app.use(cors({ origin: config.corsOrigin.split(","), credentials: false }));
  app.use(express.json({ limit: "200kb" }));
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = req.get("x-request-id") ?? crypto.randomUUID();
        res.setHeader("X-Request-Id", id);
        return id;
      },
      customProps: (req) => ({ userId: req.user?.id, role: req.user?.role }),
      redact: ["req.headers.authorization"],
    }),
  );

  app.get("/api/health", async (_req, res) => {
    await pool.query("SELECT 1");
    res.json({ status: "ok" });
  });

  app.get("/api/openapi.json", (_req, res) => res.json(openapiSpec));
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openapiSpec, { customSiteTitle: "Research Portal API" }));

  app.use("/api/auth", authRoutes({ config, users }));
  app.use("/api/requests", authenticate(config), requestRoutes({ requests }));
  app.use("/api/users", authenticate(config), userRoutes({ config, users }));
  app.use("/api", notFoundHandler);

  // In the Docker image the built React app is served by the same process.
  if (config.staticDir) {
    app.use(express.static(config.staticDir, { maxAge: "1h", index: false }));
    app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(config.staticDir, "index.html")));
  }

  app.use(errorHandler);
  return app;
}
