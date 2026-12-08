import { defineConfig } from "prisma/config";
import { migrationUrl } from "./prisma/migration-url";

// Prisma 7 no longer reads .env by itself. CI and hosting set the variable directly.
try {
  process.loadEnvFile();
} catch {
  // no .env file
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // CLI only. The app opens its own pooled connection from DATABASE_URL (src/server/db/client.ts).
  datasource: { url: migrationUrl(process.env) },
});
