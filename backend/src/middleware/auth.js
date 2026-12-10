import { verifyAccessToken } from "../auth/tokens.js";
import { forbidden, unauthorized } from "../lib/errors.js";

/** Authentication: require a valid `Authorization: Bearer <jwt>` header. */
export function authenticate(config) {
  return (req, _res, next) => {
    const header = req.get("authorization") ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) return next(unauthorized());
    try {
      req.user = verifyAccessToken(token, config);
      return next();
    } catch (err) {
      const msg = err.name === "TokenExpiredError" ? "token expired" : "invalid token";
      return next(unauthorized(msg));
    }
  };
}

/** Authorization: allow only the listed roles. */
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(forbidden(`requires role: ${roles.join(" or ")}`));
    }
    return next();
  };
}
