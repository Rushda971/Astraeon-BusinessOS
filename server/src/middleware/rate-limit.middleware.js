import { AppError } from "../utils/app-error.js";
import { createHash } from "node:crypto";
import prisma from "../config/prisma.js";

const bucketKey = (req, windowStartMs, scopePath = true) => {
  const path = scopePath ? req.path || "" : "";
  return createHash("sha256").update(`${req.ip}:${req.baseUrl}:${path}:${windowStartMs}`).digest("hex");
};

const setRateHeaders = (res, maxRequests, requestCount, windowMs, now) => {
  const remaining = Math.max(0, maxRequests - requestCount);
  res?.set?.("RateLimit-Limit", String(maxRequests));
  res?.set?.("RateLimit-Remaining", String(remaining));
  res?.set?.("RateLimit-Reset", String(Math.ceil((Math.floor(now / windowMs) * windowMs + windowMs) / 1000)));
  if (requestCount > maxRequests) {
    res?.set?.("Retry-After", String(Math.max(1, Math.ceil((Math.floor(now / windowMs) * windowMs + windowMs - now) / 1000))));
  }
};

// Fast per-process guard for ordinary ERP traffic. Do not make every page read
// perform a database write just to enforce the broad API ceiling.
export const createMemoryRateLimiter = ({ windowMs, maxRequests, clock = Date.now, maxBuckets = 50_000 }) => {
  const buckets = new Map();
  let lastCleanupAt = 0;
  return (req, res, next) => {
    const now = clock();
    const windowStartMs = Math.floor(now / windowMs) * windowMs;
    const id = bucketKey(req, windowStartMs, false);
    if (now - lastCleanupAt >= Math.min(windowMs, 5 * 60 * 1000) || buckets.size >= maxBuckets) {
      lastCleanupAt = now;
      for (const [key, bucket] of buckets) if (bucket.windowStartMs < windowStartMs) buckets.delete(key);
      if (buckets.size >= maxBuckets) {
        let evicted = 0;
        for (const key of buckets.keys()) {
          buckets.delete(key);
          evicted += 1;
          if (evicted >= Math.ceil(maxBuckets * 0.1)) break;
        }
      }
    }
    const requestCount = (buckets.get(id)?.requestCount || 0) + 1;
    buckets.set(id, { requestCount, windowStartMs });
    setRateHeaders(res, maxRequests, requestCount, windowMs, now);
    if (requestCount > maxRequests) return next(new AppError("Too many requests. Please try again shortly.", 429));
    return next();
  };
};

// Persistent limiter remains on credential and OTP endpoints so attempts are
// shared across API instances and restarts.
export const createRateLimiter = ({ windowMs, maxRequests, store = prisma, clock = Date.now }) => {
  let lastCleanupAt = 0;
  return async (req, res, next) => {
    const now = clock();
    const windowStartMs = Math.floor(now / windowMs) * windowMs;
    const windowStart = new Date(windowStartMs);
    const id = bucketKey(req, windowStartMs);
    try {
      if (now - lastCleanupAt > 60 * 60 * 1000) {
        lastCleanupAt = now;
        await store.apiRateLimitBucket.deleteMany({ where: { windowStart: { lt: new Date(now - 24 * 60 * 60 * 1000) } } });
      }
      const bucket = await store.apiRateLimitBucket.upsert({
        where: { id },
        create: { id, requestCount: 1, windowStart },
        update: { requestCount: { increment: 1 } },
        select: { requestCount: true },
      });
      setRateHeaders(res, maxRequests, bucket.requestCount, windowMs, now);
      if (bucket.requestCount > maxRequests) return next(new AppError("Too many requests. Please try again shortly.", 429));
      return next();
    } catch {
      return next(new AppError("Request protection is temporarily unavailable.", 503));
    }
  };
};
