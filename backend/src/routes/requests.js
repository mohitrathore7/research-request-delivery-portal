import { Router } from "express";
import { z } from "zod";
import { availableActions, checkTransition, STATUSES } from "../domain/workflow.js";
import { forbidden, notFound } from "../lib/errors.js";
import { requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";

const CATEGORIES = ["market_analysis", "vendor_evaluation", "technology_trend", "competitive_landscape"];
const PRIORITIES = ["low", "normal", "high", "urgent"];
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");
const uuid = z.string().uuid();

const createSchema = z.object({
  title: z.string().trim().min(5).max(200),
  description: z.string().trim().min(20).max(10_000),
  category: z.enum(CATEGORIES),
  priority: z.enum(PRIORITIES).optional(),
  dueDate: isoDate.optional(),
});

const listSchema = z.object({
  status: z
    .string()
    .refine((s) => s.split(",").every((x) => STATUSES.includes(x)), "unknown status")
    .optional(),
  priority: z.enum(PRIORITIES).optional(),
  category: z.enum(CATEGORIES).optional(),
  assignee: z.enum(["me", "unassigned"]).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const transitionSchema = z.object({
  action: z.string(),
  note: z.string().trim().max(2000).optional(),
  assigneeId: uuid.optional(),
  priority: z.enum(PRIORITIES).optional(),
  dueDate: isoDate.optional(),
  expectedVersion: z.number().int().positive().optional(),
  deliverable: z
    .object({
      title: z.string().trim().min(3).max(200),
      summary: z.string().trim().min(10).max(2000),
      content: z.string().trim().min(10).max(100_000),
    })
    .optional(),
});

const commentSchema = z.object({
  body: z.string().trim().min(1).max(5000),
  internal: z.boolean().default(false),
});

const idParam = z.object({ id: uuid });

export function requestRoutes({ requests }) {
  const router = Router();

  async function loadVisible(req) {
    const found = await requests.getVisible(req.valid.params.id, req.user);
    if (!found) throw notFound("request not found"); // 404, not 403: don't leak existence
    return found;
  }

  router.post("/", requireRole("client"), validate(createSchema), async (req, res) => {
    const created = await requests.create(req.user, req.valid.body);
    res.status(201).location(`/api/requests/${created.id}`).json({ request: created });
  });

  router.get("/", validate(listSchema, "query"), async (req, res) => {
    const page = await requests.list(req.user, req.valid.query);
    res.json({ items: page.items, nextCursor: page.nextCursor });
  });

  router.get("/stats", async (req, res) => {
    res.json({ stats: await requests.stats(req.user) });
  });

  router.get("/:id", validate(idParam, "params"), async (req, res) => {
    const request = await loadVisible(req);
    const [timeline, comments] = await Promise.all([
      requests.timeline(request.id),
      requests.comments(request.id, { includeInternal: req.user.role !== "client" }),
    ]);
    res.json({
      request,
      ...timeline,
      comments,
      availableActions: availableActions(request, req.user),
    });
  });

  router.post(
    "/:id/transitions",
    validate(idParam, "params"),
    validate(transitionSchema),
    async (req, res) => {
      await loadVisible(req);
      const { action, expectedVersion, ...input } = req.valid.body;
      await requests.transition(req.valid.params.id, req.user, {
        action,
        expectedVersion,
        input,
        check: (current) => checkTransition(action, current, req.user, input),
      });
      const updated = await requests.getVisible(req.valid.params.id, req.user);
      res.json({
        request: updated,
        availableActions: updated ? availableActions(updated, req.user) : [],
      });
    },
  );

  router.post(
    "/:id/comments",
    validate(idParam, "params"),
    validate(commentSchema),
    async (req, res) => {
      const request = await loadVisible(req);
      const { body, internal } = req.valid.body;
      if (internal && req.user.role === "client") throw forbidden("clients cannot post internal notes");
      const comment = await requests.addComment(request.id, req.user, { body, internal });
      res.status(201).json({ comment });
    },
  );

  return router;
}
