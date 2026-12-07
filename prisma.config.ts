import { defineConfig } from "prisma/config";

// Prisma 7 no longer reads .env by itself. CI and hosting set the variable directly.
try {
  process.loadEnvFile();
} catch {
  // no .env file
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Empty fallback lets `generate` and `validate` run without a database.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
