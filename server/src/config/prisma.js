import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient as PostgresPrismaClient } from "../generated/postgres-client-tenant/index.js";
import { currentRestaurantId, scopePrismaArgs } from "../utils/tenant-context.js";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

// Reuse one client during hot reloads and one fresh client in production.
const prisma = globalThis.prisma || new PostgresPrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
  }),
  log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
}).$extends({
  query: {
    $allModels: {
      $allOperations({ model, operation, args, query }) {
        return query(scopePrismaArgs(model, operation, args, currentRestaurantId()));
      },
    },
  },
});

if (process.env.NODE_ENV !== "production") {
  globalThis.prisma = prisma;
}

export default prisma;
