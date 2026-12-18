import "dotenv/config";
import { defineConfig } from "prisma/config";

const datasourceUrl =
  process.env.DIRECT_URL ||
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.DATABASE_URL;

if (!datasourceUrl) {
  throw new Error("Set DIRECT_URL or DATABASE_URL_UNPOOLED before running Prisma migrations.");
}

export default defineConfig({
  schema: "prisma/postgres/schema.prisma",
  migrations: {
    path: "prisma/postgres/migrations",
  },
  datasource: {
    url: datasourceUrl,
  },
});
