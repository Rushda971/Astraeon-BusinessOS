import { AppError } from "../utils/app-error.js";
import { verifyToken } from "../utils/jwt.js";
import prisma from "../config/prisma.js";
import { runWithRestaurant } from "../utils/tenant-context.js";
import { permissionsForRole } from "../utils/permissions.js";

const readCookie = (cookieHeader, name) => {
  if (!cookieHeader) return null;
  const prefix = `${name}=`;
  const value = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  return value ? decodeURIComponent(value.slice(prefix.length)) : null;
};

export const createAuthenticate = (findSession = (tokenId) => prisma.authSession.findUnique({ where: { tokenId }, include: { user: { select: { id: true, restaurantId: true, email: true, role: true, status: true } } } })) => async (req, _res, next) => {
  try {
    const authorization = req.headers.authorization;
    const bearerToken = authorization?.startsWith("Bearer ") ? authorization.slice(7).trim() : null;
    // Prefer the explicit API credential. This keeps legacy/stale cookies from
    // overriding a valid Authorization: Bearer token.
    const token = bearerToken || readCookie(req.headers.cookie, "astraeon_session");

    if (!token) {
      throw new AppError("Authentication token is required.", 401);
    }

    const payload = verifyToken(token);
    if (!payload.jti) throw new AppError("Invalid or expired authentication token.", 401);
    const session = await findSession(payload.jti);
    const sessionUser = session?.user;
    if (!session || session.userId !== Number(payload.sub) || session.revokedAt || session.expiresAt <= new Date() || !sessionUser || sessionUser.status !== 'ACTIVE') {
      throw new AppError("Invalid or expired authentication token.", 401);
    }
    req.user = { id: sessionUser.id, email: sessionUser.email, role: sessionUser.role, restaurantId: sessionUser.restaurantId, permissions: permissionsForRole(sessionUser.role) };
    req.authSessionId = payload.jti;
    return runWithRestaurant(sessionUser.restaurantId, next);
  } catch (error) {
    if (error.name === "TokenExpiredError" || error.name === "JsonWebTokenError") {
      return next(new AppError("Invalid or expired authentication token.", 401));
    }

    return next(error);
  }
};

export const authenticate = createAuthenticate();
