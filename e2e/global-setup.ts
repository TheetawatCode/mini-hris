import { execFileSync } from "node:child_process";
import { e2eDatabaseUrl, e2eSeedPassword } from "./database-url";

/** Migrates, empties and seeds the e2e database before the run. */
export default function globalSetup() {
  const env = {
    ...process.env,
    DATABASE_URL: e2eDatabaseUrl(),
    // prisma.config.ts prefers this one for migrations; .env must not redirect them.
    DATABASE_URL_UNPOOLED: e2eDatabaseUrl(),
    SEED_USER_PASSWORD: e2eSeedPassword(),
  };
  for (const args of [
    ["prisma", "migrate", "deploy"],
    ["tsx", "e2e/reset-db.ts"],
  ]) {
    execFileSync("pnpm", ["exec", ...args], { env, stdio: "pipe" });
  }
}
