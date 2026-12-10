import { Router } from "express";
import { z } from "zod";
import { hashPassword } from "../auth/tokens.js";
import { AppError, badRequest, notFound } from "../lib/errors.js";
import { requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";

const ROLES = ["client", "analyst", "admin"];

const createSchema = z.object({
  email: z.string().email().max(254),
  name: z.string().trim().min(2).max(100),
  password: z.string().min(10).max(128),
  role: z.enum(ROLES),
  organization: z.string().trim().max(120).optional(),
});

const updateSchema = z
  .object({ role: z.enum(ROLES).optional(), isActive: z.boolean().optional() })
  .refine((v) => v.role !== undefined || v.isActive !== undefined, "nothing to update");

export function userRoutes({ config, users }) {
  const router = Router();

  // Analysts need the analyst list to triage; only admins see everyone.
  router.get("/analysts", requireRole("analyst", "admin"), async (_req, res) => {
    res.json({ items: await users.analystsWithWorkload() });
  });

  router.get(
    "/",
    requireRole("admin"),
    validate(z.object({ role: z.enum(ROLES).optional() }), "query"),
    async (req, res) => {
      res.json({ items: await users.list(req.valid.query) });
    },
  );

  router.post("/", requireRole("admin"), validate(createSchema), async (req, res) => {
    const { password, ...rest } = req.valid.body;
    if (await users.findByEmailWithHash(rest.email)) {
      throw new AppError(409, "email_taken", "an account with this e-mail already exists");
    }
    const user = await users.create({
      ...rest,
      passwordHash: await hashPassword(password, config.bcryptRounds),
    });
    res.status(201).json({ user });
  });

  router.patch(
    "/:id",
    requireRole("admin"),
    validate(z.object({ id: z.string().uuid() }), "params"),
    validate(updateSchema),
    async (req, res) => {
      if (req.valid.params.id === req.user.id) {
        throw badRequest("admins cannot change their own role or deactivate themselves");
      }
      const user = await users.update(req.valid.params.id, req.valid.body);
      if (!user) throw notFound("user not found");
      res.json({ user });
    },
  );

  return router;
}
