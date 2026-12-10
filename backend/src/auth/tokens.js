import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

export function signAccessToken(user, config) {
  return jwt.sign({ role: user.role, name: user.name }, config.jwtSecret, {
    subject: user.id,
    expiresIn: config.jwtExpiresIn,
    issuer: config.jwtIssuer,
    algorithm: "HS256",
  });
}

/** Returns {id, role, name} or throws (expired / tampered / wrong issuer). */
export function verifyAccessToken(token, config) {
  const payload = jwt.verify(token, config.jwtSecret, {
    issuer: config.jwtIssuer,
    algorithms: ["HS256"], // pin the algorithm - never accept "none"
  });
  return { id: payload.sub, role: payload.role, name: payload.name };
}

export const hashPassword = (plain, rounds) => bcrypt.hash(plain, rounds);
export const verifyPassword = (plain, hash) => bcrypt.compare(plain, hash);

// When the e-mail is unknown we still run bcrypt against a dummy hash (same cost), so
// "unknown email" and "wrong password" take the same time - no user enumeration.
const dummyHashes = new Map();
export function dummyHash(rounds) {
  if (!dummyHashes.has(rounds)) dummyHashes.set(rounds, bcrypt.hashSync("dummy-password", rounds));
  return dummyHashes.get(rounds);
}
