import bcrypt from "bcrypt";

import prisma from "../config/prisma.js";
import { AppError } from "../utils/app-error.js";
import { buildOtpEmail } from "../utils/auth-email.js";
import { generateSessionToken } from "../utils/jwt.js";
import { sendAuthEmail } from "../utils/mail.js";
import { permissionsForRole } from "../utils/permissions.js";
import { recordAuditEvent } from "../utils/audit.js";
import { OTP_COOLDOWN_MS, OTP_TTL_MS, generateOtp, hashOtp, otpMatches } from "../utils/otp.js";
import {
  validateForgotPasswordInput,
  validateLoginInput,
  validateProfileInput,
  validateChangePasswordInput,
  validateOtpInput,
  validateRegisterInput,
  validateResetPasswordInput,
} from "../utils/validation.js";

const PASSWORD_SALT_ROUNDS = 12;
const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: Number(process.env.JWT_COOKIE_MAX_AGE_MS) || 7 * 24 * 60 * 60 * 1000,
};

// Shared selection guarantees password hashes never leave the server.
const publicUserFields = {
  id: true,
  fullName: true,
  email: true,
  role: true,
  createdAt: true,
  updatedAt: true,
  restaurant: { select: { id: true, name: true } },
};

const issueOtp = async (user, purpose) => {
  const otp = generateOtp();
  const now = new Date();
  const data = purpose === "verification"
    ? { verificationOtpHash: hashOtp(otp), verificationOtpExpiresAt: new Date(now.getTime() + OTP_TTL_MS), verificationOtpSentAt: now }
    : { resetOtpHash: hashOtp(otp), resetOtpExpiresAt: new Date(now.getTime() + OTP_TTL_MS), resetOtpSentAt: now };

  await prisma.user.update({ where: { id: user.id }, data });
  await sendAuthEmail({ to: user.email, ...buildOtpEmail(otp, purpose) });
};

const ensureCooldown = (sentAt) => {
  if (sentAt && Date.now() - sentAt.getTime() < OTP_COOLDOWN_MS) {
    throw new AppError("Please wait before requesting another OTP.", 429);
  }
};

export const register = async (req, res, next) => {
  try {
    const { fullName, restaurantName, email, password } = validateRegisterInput(req.body);

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new AppError("An account with this email already exists.", 409);
    }

    const hashedPassword = await bcrypt.hash(password, PASSWORD_SALT_ROUNDS);
    const user = await prisma.$transaction(async (tx) => {
      const restaurant = await tx.restaurant.create({ data: { name: restaurantName } });
      return tx.user.create({
        // The first account for a new restaurant owns that isolated workspace.
        data: { fullName, email, password: hashedPassword, role: "OWNER", restaurantId: restaurant.id },
        select: { ...publicUserFields, restaurantId: true },
      });
    });

    try {
      await issueOtp(user, "verification");
    } catch (error) {
      await prisma.user.delete({ where: { id: user.id } }).catch(() => undefined);
      await prisma.restaurant.delete({ where: { id: user.restaurantId } }).catch(() => undefined);
      throw error;
    }
    delete user.restaurantId;
    return res.status(201).json({
      success: true,
      message: "Registration successful. OTP sent successfully.",
      data: { user },
    });
  } catch (error) {
    return next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = validateLoginInput(req.body);
    const user = await prisma.user.findUnique({ where: { email }, include: { restaurant: { select: { id: true, name: true } } } });

    // Use the same response for an unknown email and incorrect password.
    if (!user || !(await bcrypt.compare(password, user.password))) {
      if (user) await recordAuditEvent({ restaurantId: user.restaurantId, actorId: user.id, action: 'LOGIN_FAILED', resourceType: 'AUTH', outcome: 'DENIED' }).catch(() => undefined);
      throw new AppError("Invalid email or password.", 401);
    }

    if (!user.emailVerified) {
      await recordAuditEvent({ restaurantId: user.restaurantId, actorId: user.id, action: 'LOGIN_FAILED', resourceType: 'AUTH', outcome: 'DENIED', metadata: { reason: 'EMAIL_UNVERIFIED' } }).catch(() => undefined);
      throw new AppError("Email is not verified.", 403);
    }

    if (user.status === "INACTIVE") {
      await recordAuditEvent({ restaurantId: user.restaurantId, actorId: user.id, action: 'LOGIN_FAILED', resourceType: 'AUTH', outcome: 'DENIED', metadata: { reason: 'ACCOUNT_INACTIVE' } }).catch(() => undefined);
      throw new AppError("This account is inactive.", 403);
    }

    const session = generateSessionToken(user);
    await prisma.authSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await prisma.authSession.create({ data: { tokenId: session.sessionId, userId: user.id, expiresAt: session.expiresAt } });
    const safeUser = { id: user.id, fullName: user.fullName, email: user.email, role: user.role, status: user.status, createdAt: user.createdAt, updatedAt: user.updatedAt };
    await recordAuditEvent({ restaurantId: user.restaurantId, actorId: user.id, action: 'LOGIN_SUCCEEDED', resourceType: 'AUTH' }).catch(() => undefined);
    delete safeUser.restaurantId;

    // The React client authenticates every protected API request with this JWT.
    // Remove legacy cookie sessions so a stale cookie cannot interfere with the
    // freshly issued bearer token after a JWT secret rotation.
    res.clearCookie("astraeon_session", { ...sessionCookieOptions, maxAge: undefined });
    return res.status(200).json({
      success: true,
      message: "Login successful.",
      data: { token: session.token, user: safeUser, permissions: permissionsForRole(user.role) },
    });
  } catch (error) {
    return next(error);
  }
};

export const verifyOtp = async (req, res, next) => {
  try {
    const { email, otp } = validateOtpInput(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || user.emailVerified || !user.verificationOtpHash) throw new AppError("Invalid OTP.", 400);
    if (!user.verificationOtpExpiresAt || user.verificationOtpExpiresAt <= new Date()) throw new AppError("OTP expired.", 400);
    if (!otpMatches(otp, user.verificationOtpHash)) throw new AppError("Invalid OTP.", 400);

    const verifiedUser = await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, verificationOtpHash: null, verificationOtpExpiresAt: null, verificationOtpSentAt: null },
      select: publicUserFields,
    });
    return res.status(200).json({ success: true, message: "Email verified successfully.", data: { user: verifiedUser } });
  } catch (error) { return next(error); }
};

export const resendOtp = async (req, res, next) => {
  try {
    const { email } = validateForgotPasswordInput(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || user.emailVerified) return res.status(202).json({ success: true, message: "If an account exists and needs verification, an OTP has been sent." });
    ensureCooldown(user.verificationOtpSentAt);
    await issueOtp(user, "verification");
    return res.status(200).json({ success: true, message: "OTP sent successfully." });
  } catch (error) { return next(error); }
};

export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = validateForgotPasswordInput(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      ensureCooldown(user.resetOtpSentAt);
      await issueOtp(user, "reset");
    }
    return res.status(202).json({ success: true, message: "If an account exists, a password reset OTP has been sent." });
  } catch (error) { return next(error); }
};

export const resetPassword = async (req, res, next) => {
  try {
    const { email, otp, password } = validateResetPasswordInput(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user?.resetOtpHash) throw new AppError("Invalid OTP.", 400);
    if (!user.resetOtpExpiresAt || user.resetOtpExpiresAt <= new Date()) throw new AppError("OTP expired.", 400);
    if (!otpMatches(otp, user.resetOtpHash)) throw new AppError("Invalid OTP.", 400);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { password: await bcrypt.hash(password, PASSWORD_SALT_ROUNDS), resetOtpHash: null, resetOtpExpiresAt: null, resetOtpSentAt: null },
      });
      await tx.authSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    return res.status(200).json({ success: true, message: "Password reset successful." });
  } catch (error) { return next(error); }
};

export const getProfile = async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: publicUserFields,
    });

    if (!user) {
      throw new AppError("User no longer exists.", 404);
    }

    return res.status(200).json({ success: true, data: { user, permissions: permissionsForRole(user.role) } });
  } catch (error) {
    return next(error);
  }
};

export const updateProfile = async (req, res, next) => {
  try {
    const { fullName } = validateProfileInput(req.body);
    const user = await prisma.user.update({ where: { id: req.user.id }, data: { fullName }, select: publicUserFields });
    return res.status(200).json({ success: true, message: "Profile updated successfully.", data: { user } });
  } catch (error) { return next(error); }
};

export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = validateChangePasswordInput(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user || !(await bcrypt.compare(currentPassword, user.password))) throw new AppError("Current password is incorrect.", 400);
    const password = await bcrypt.hash(newPassword, PASSWORD_SALT_ROUNDS);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: req.user.id }, data: { password } });
      await tx.authSession.updateMany({ where: { userId: req.user.id, tokenId: { not: req.authSessionId }, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    await recordAuditEvent({ restaurantId: req.user.restaurantId, actorId: req.user.id, action: 'PASSWORD_CHANGED', resourceType: 'SECURITY' }).catch(() => undefined);
    return res.status(200).json({ success: true, message: "Password changed. Other active sessions were signed out." });
  } catch (error) { return next(error); }
};

export const getSessions = async (req, res, next) => {
  try {
    const sessions = await prisma.authSession.findMany({
      where: { userId: req.user.id, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { tokenId: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: "desc" },
    });
    return res.status(200).json({ success: true, data: { sessions: sessions.map(({ tokenId, ...session }) => ({ ...session, id: tokenId, current: tokenId === req.authSessionId })) } });
  } catch (error) { return next(error); }
};

export const revokeSession = async (req, res, next) => {
  try {
    const tokenId = String(req.params.tokenId || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tokenId)) throw new AppError("Session id is invalid.", 400);
    const result = await prisma.authSession.updateMany({ where: { tokenId, userId: req.user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!result.count) throw new AppError("Session not found or already signed out.", 404);
    return res.status(200).json({ success: true, message: "Session signed out successfully.", data: { current: tokenId === req.authSessionId } });
  } catch (error) { return next(error); }
};

export const logout = async (req, res, next) => {
  try {
    if (req.authSessionId) {
      await prisma.authSession.updateMany({ where: { tokenId: req.authSessionId, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    res.clearCookie("astraeon_session", { ...sessionCookieOptions, maxAge: undefined });
    return res.status(200).json({
      success: true,
      message: "Logout successful.",
    });
  } catch (error) {
    return next(error);
  }
};
