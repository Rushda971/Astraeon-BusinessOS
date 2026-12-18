import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";

export const assertJwtConfig = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 characters.");
  }
};

const getJwtSecret = () => {
  assertJwtConfig();
  return process.env.JWT_SECRET;
};

// Sign only the claims needed to identify and authorize the authenticated user.
export const generateSessionToken = (user) => {
  const sessionId = randomUUID();
  const token = jwt.sign(
    { sub: user.id, email: user.email, role: user.role, jti: sessionId },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" },
  );
  const { exp } = jwt.decode(token);
  return { token, sessionId, expiresAt: new Date(exp * 1000) };
};

export const generateToken = (user) => generateSessionToken(user).token;

export const verifyToken = (token) => jwt.verify(token, getJwtSecret(), { algorithms: ["HS256"] });
