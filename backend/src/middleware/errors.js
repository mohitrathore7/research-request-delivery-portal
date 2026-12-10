import { AppError } from "../lib/errors.js";

// Postgres error codes we translate into client errors.
const PG_UNIQUE = "23505";
const PG_FK = "23503";
const PG_CHECK = "23514";
const PG_INVALID_TEXT = "22P02";

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: "not_found", message: `no route ${req.method} ${req.path}` } });
}

export function errorHandler(err, req, res, _next) {
  let status = 500;
  let body = { code: "internal_error", message: "unexpected error" };

  if (err instanceof AppError) {
    status = err.status;
    body = { code: err.code, message: err.message, ...(err.details && { details: err.details }) };
  } else if (err.type === "entity.parse.failed") {
    status = 400;
    body = { code: "bad_json", message: "request body is not valid JSON" };
  } else if (err.code === PG_UNIQUE) {
    status = 409;
    body = { code: "conflict", message: "a record with this value already exists" };
  } else if ([PG_FK, PG_CHECK, PG_INVALID_TEXT].includes(err.code)) {
    status = 400;
    body = { code: "validation_error", message: "invalid reference or value" };
  }

  if (status >= 500) req.log?.error({ err }, "unhandled error");
  res.status(status).json({ error: body });
}
