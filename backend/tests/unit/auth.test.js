import jwt from "jsonwebtoken";
import { describe, expect, it, vi } from "vitest";
import { signAccessToken, verifyAccessToken } from "../../src/auth/tokens.js";
import { loadConfig } from "../../src/config.js";
import { decodeCursor, encodeCursor } from "../../src/lib/cursor.js";
import { authenticate, requireRole } from "../../src/middleware/auth.js";

const config = loadConfig({ jwtSecret: "unit-test-secret-unit-test-secret-1234", jwtExpiresIn: "5m" });
const user = { id: "6f1c2b0e-0000-4000-8000-000000000001", role: "analyst", name: "Ana" };

function run(mw, req) {
  const next = vi.fn();
  mw(req, {}, next);
  return next.mock.calls[0][0];
}
const reqWith = (auth) => ({ get: (h) => (h === "authorization" ? auth : undefined) });

describe("JWT", () => {
  it("round-trips user id and role", () => {
    const token = signAccessToken(user, config);
    expect(verifyAccessToken(token, config)).toEqual(user);
  });

  it("rejects a token signed with another secret", () => {
    const token = signAccessToken(user, { ...config, jwtSecret: "another-secret-another-secret-12" });
    expect(() => verifyAccessToken(token, config)).toThrow();
  });

  it("rejects alg=none tokens (algorithm pinning)", () => {
    const forged = jwt.sign({ role: "admin" }, null, {
      algorithm: "none", subject: user.id, issuer: config.jwtIssuer,
    });
    expect(() => verifyAccessToken(forged, config)).toThrow();
  });

  it("rejects a tampered payload (role escalation)", () => {
    const [h, , s] = signAccessToken(user, config).split(".");
    const evil = Buffer.from(JSON.stringify({ sub: user.id, role: "admin", iss: config.jwtIssuer }))
      .toString("base64url");
    expect(() => verifyAccessToken(`${h}.${evil}.${s}`, config)).toThrow();
  });
});

describe("authenticate middleware", () => {
  it("sets req.user for a valid bearer token", () => {
    const req = reqWith(`Bearer ${signAccessToken(user, config)}`);
    expect(run(authenticate(config), req)).toBeUndefined();
    expect(req.user.role).toBe("analyst");
  });

  it.each([undefined, "Basic abc", "Bearer", "Bearer not.a.jwt"])("401 for header %s", (h) => {
    expect(run(authenticate(config), reqWith(h))).toMatchObject({ status: 401 });
  });

  it("reports expired tokens clearly", () => {
    const expired = signAccessToken(user, { ...config, jwtExpiresIn: "-1s" });
    expect(run(authenticate(config), reqWith(`Bearer ${expired}`))).toMatchObject({
      status: 401,
      message: "token expired",
    });
  });
});

describe("requireRole", () => {
  it("allows listed roles and blocks others", () => {
    expect(run(requireRole("admin", "analyst"), { user })).toBeUndefined();
    expect(run(requireRole("admin"), { user })).toMatchObject({ status: 403 });
    expect(run(requireRole("admin"), {})).toMatchObject({ status: 401 });
  });
});

describe("keyset cursor", () => {
  it("round-trips and rejects garbage", () => {
    const row = { created_at: new Date("2026-01-02T03:04:05.678Z"), id: user.id };
    expect(decodeCursor(encodeCursor(row))).toEqual({ createdAt: "2026-01-02T03:04:05.678Z", id: user.id });
    expect(() => decodeCursor("nonsense")).toThrowError(expect.objectContaining({ status: 400 }));
    expect(() => decodeCursor(Buffer.from("2026-01-01|' OR 1=1 --").toString("base64url"))).toThrow();
  });
});

describe("config", () => {
  it("refuses a short JWT secret in production", () => {
    expect(() => loadConfig({ nodeEnv: "production", jwtSecret: "short" })).toThrow(/JWT_SECRET/);
  });
});
