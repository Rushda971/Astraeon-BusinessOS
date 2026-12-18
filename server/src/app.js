import dotenv from "dotenv";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import path from "node:path";
import { fileURLToPath } from "node:url";

import authRoutes from "./routes/auth.routes.js";
import employeeRoutes from "./routes/employee.routes.js";
import inventoryRoutes from "./routes/inventory.routes.js";
import salesRoutes from "./routes/sales.routes.js";
import ordersRoutes from "./routes/orders.routes.js";
import menuRoutes from "./routes/menu.routes.js";
import recipesRoutes from "./routes/recipes.routes.js";
import foodSafetyRoutes from "./routes/food-safety.routes.js";
import userRoutes from "./routes/user.routes.js";
import customersRoutes from "./routes/customers.routes.js";
import restaurantRoutes from "./routes/restaurant.routes.js";
import reportsRoutes from "./routes/reports.routes.js";
import financeRoutes from "./routes/finance.routes.js";
import reservationsRoutes from "./routes/reservations.routes.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import { createMemoryRateLimiter } from "./middleware/rate-limit.middleware.js";
import prisma from "./config/prisma.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
// Resolve the backend environment file from this module, not the shell's cwd.
dotenv.config({ path: path.resolve(currentDirectory, "../.env") });

const app = express();
const frontendDirectory = path.resolve(currentDirectory, "../../client/app/dist");
const apiRateLimiter = createMemoryRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 900 });
const isProduction = process.env.NODE_ENV === "production";
const corsOriginSetting = process.env.CORS_ORIGIN || (isProduction ? "" : "http://localhost:3000,http://localhost:5000,http://localhost:5173,http://127.0.0.1:5173");
if (isProduction && !corsOriginSetting.trim()) {
  throw new Error("CORS_ORIGIN must list the trusted HTTPS frontend origins in production.");
}
const configuredCorsOrigins = corsOriginSetting
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
if (isProduction && configuredCorsOrigins.some((origin) => {
  try { return new URL(origin).protocol !== "https:"; } catch { return true; }
})) {
  throw new Error("Production CORS_ORIGIN entries must be valid HTTPS origins.");
}
const allowedCorsOrigins = new Set(configuredCorsOrigins);
for (const origin of configuredCorsOrigins) {
  try {
    const url = new URL(origin);
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      url.hostname = url.hostname === "localhost" ? "127.0.0.1" : "localhost";
      allowedCorsOrigins.add(url.origin);
    }
  } catch {
    // Ignore malformed optional origins; valid configured origins remain usable.
  }
}

// Security and request parsing middleware shared by every route.
app.disable("x-powered-by");
// Trust only the first proxy hop when explicitly enabled by the deployment.
// This keeps IP-based throttling meaningful behind a single trusted platform proxy.
app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      imgSrc: ["'self'", "data:", "https:"],
      fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
      connectSrc: ["'self'", "https:", "wss:"],
      upgradeInsecureRequests: isProduction ? [] : null,
    },
  },
  hsts: isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
}));
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedCorsOrigins.has(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: "10kb" }));
app.use("/frontend", express.static(frontendDirectory));
// ERP data and authentication responses contain private workspace information.
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store, max-age=0");
  res.set("Pragma", "no-cache");
  next();
});

// Lightweight endpoint for deployment and uptime checks.
app.get("/", (_req, res) => {
  res.status(200).json({ success: true, message: "Astraeon Restaurant ERP API is running." });
});

app.get("/health/live", (_req, res) => {
  res.status(200).json({ success: true, status: "ok" });
});

app.get("/health/ready", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({ success: true, status: "ready", checks: { database: "ok" } });
  } catch {
    res.status(503).json({ success: false, status: "not-ready", checks: { database: "unavailable" } });
  }
});

app.use("/api", apiRateLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/employees", employeeRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/sales", salesRoutes);
app.use("/api/orders", ordersRoutes);
app.use("/api/menu", menuRoutes);
app.use("/api/recipes", recipesRoutes);
app.use("/api/food-safety", foodSafetyRoutes);
app.use("/api/users", userRoutes);
app.use("/api/customers", customersRoutes);
app.use("/api/restaurant", restaurantRoutes);
app.use("/api/reports", reportsRoutes);
app.use("/api/finance", financeRoutes);
app.use("/api/reservations", reservationsRoutes);

// Keep these last so unmatched routes and thrown errors get one JSON shape.
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
