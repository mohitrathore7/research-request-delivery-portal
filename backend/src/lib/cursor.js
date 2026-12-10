// Opaque keyset-pagination cursor: base64url("<created_at ISO>|<uuid>").
import { badRequest } from "./errors.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeCursor(row) {
  const ts = row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at;
  return Buffer.from(`${ts}|${row.id}`).toString("base64url");
}

export function decodeCursor(cursor) {
  let decoded;
  try {
    decoded = Buffer.from(cursor, "base64url").toString("utf8");
  } catch {
    throw badRequest("invalid cursor");
  }
  const [ts, id] = decoded.split("|");
  if (!ts || !id || !UUID_RE.test(id) || Number.isNaN(Date.parse(ts))) {
    throw badRequest("invalid cursor");
  }
  return { createdAt: ts, id };
}
