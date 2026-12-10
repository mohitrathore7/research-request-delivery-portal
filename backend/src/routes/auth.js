import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { dummyHash, hashPassword, signAccessToken, verifyPassword } from "../auth/tokens.js";
import { AppError, notFound } from "../lib/errors.js";
import { authenticate } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";

const password = z
  .string()
  .min(10, "password must be at least 10 characters")
  .max(128)
  .regex(/[A-Za-z]/, "password must contain a letter")
  .regex(/[0-9]/, "password must contain a number");

const registerSchema = z.object({
  email: z.string().email().max(254),
  name: z.string().trim().min(2).max(100),
  password,
  organization: z.string().trim().max(120).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(128),
});

export function authRoutes({ config, users }) {
  const router = Router();
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.loginRateLimit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: { code: "rate_limited", message: "too many attempts, try again later" } },
  });

  const session = (user) => ({ token: signAccessToken(user, config), user });

  // Self-registration always creates a *client*. Analysts/admins are created by admins.
  router.post("/register", loginLimiter, validate(registerSchema), async (req, res) => {
    const { email, name, password: pw, organization } = req.valid.body;
    if (await users.findByEmailWithHash(email)) {
      throw new AppError(409, "email_taken", "an account with this e-mail already exists");
    }
    const user = await users.create({
      email,
      name,
      organization,
      role: "client",
      passwordHash: await hashPassword(pw, config.bcryptRounds),
    });
    res.status(201).json(session(user));
  });

  router.post("/login", loginLimiter, validate(loginSchema), async (req, res) => {
    const { email, password: pw } = req.valid.body;
    const found = await users.findByEmailWithHash(email);
    const ok = await verifyPassword(pw, found?.password_hash ?? dummyHash(config.bcryptRounds));
    if (!found || !ok || !found.is_active) {
      throw new AppError(401, "invalid_credentials", "e-mail or password is incorrect");
    }
    const { password_hash: _omit, ...user } = found;
    res.json(session(user));
  });

  router.get("/me", authenticate(config), async (req, res) => {
    const user = await users.findById(req.user.id);
    if (!user || !user.is_active) throw notFound("user not found");
    res.json({ user });
  });

  return router;
}
