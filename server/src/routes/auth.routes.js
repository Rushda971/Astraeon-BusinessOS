import { Router } from "express";

import {
  forgotPassword,
  changePassword,
  getSessions,
  getProfile,
  login,
  logout,
  register,
  resendOtp,
  resetPassword,
  revokeSession,
  updateProfile,
  verifyOtp,
} from "../controllers/auth.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { createRateLimiter } from "../middleware/rate-limit.middleware.js";

const router = Router();
const credentialAttemptLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 10 });

router.post("/register", credentialAttemptLimiter, register);
router.post("/verify-otp", credentialAttemptLimiter, verifyOtp);
router.post("/resend-otp", credentialAttemptLimiter, resendOtp);
router.post("/login", credentialAttemptLimiter, login);
router.post("/forgot-password", credentialAttemptLimiter, forgotPassword);
router.post("/reset-password", credentialAttemptLimiter, resetPassword);
router.get("/profile", authenticate, getProfile);
router.patch("/profile", authenticate, updateProfile);
router.post("/change-password", authenticate, changePassword);
router.get("/sessions", authenticate, getSessions);
router.delete("/sessions/:tokenId", authenticate, revokeSession);
router.post("/logout", authenticate, logout);

export default router;
