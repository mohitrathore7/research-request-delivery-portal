import { badRequest } from "../lib/errors.js";

/** Validate req[part] with a zod schema and replace it with the parsed value. */
export function validate(schema, part = "body") {
  return (req, _res, next) => {
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        field: i.path.join(".") || part,
        message: i.message,
      }));
      return next(badRequest(`invalid ${part}`, details));
    }
    // Express 5 makes req.query a getter, so store parsed values separately.
    req.valid = { ...(req.valid ?? {}), [part]: result.data };
    return next();
  };
}
