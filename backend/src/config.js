// Centralised configuration. Fails fast on a weak JWT secret in production.

const env = process.env;

export function loadConfig(overrides = {}) {
  const nodeEnv = env.NODE_ENV ?? "development";
  const config = {
    nodeEnv,
    port: Number(env.PORT ?? 3000),
    databaseUrl: env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/research_portal",
    jwtSecret: env.JWT_SECRET ?? "dev-only-secret-change-me-dev-only-secret",
    jwtExpiresIn: env.JWT_EXPIRES_IN ?? "1h",
    jwtIssuer: "research-portal",
    bcryptRounds: Number(env.BCRYPT_ROUNDS ?? 10),
    corsOrigin: env.CORS_ORIGIN ?? "http://localhost:5173",
    logLevel: env.LOG_LEVEL ?? (nodeEnv === "test" ? "silent" : "info"),
    loginRateLimit: Number(env.LOGIN_RATE_LIMIT ?? 20),
    staticDir: env.STATIC_DIR ?? null,
    ...overrides,
  };

  if (config.nodeEnv === "production" && config.jwtSecret.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters in production");
  }
  return config;
}
