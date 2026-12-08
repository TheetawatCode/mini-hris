import { execFileSync } from "node:child_process";
import { e2eDatabaseUrl, e2eSeedPassword } from "./database-url";

const env = () => ({
  ...process.env,
  DATABASE_URL: e2eDatabaseUrl(),
  // prisma.config.ts prefers this one for migrations; .env must not redirect them.
  DATABASE_URL_UNPOOLED: e2eDatabaseUrl(),
  SEED_USER_PASSWORD: e2eSeedPassword(),
});

/** Empties and seeds the e2e database again. Also used by specs that change what others rely on (E5). */
export function resetE2eDatabase() {
  execFileSync("pnpm", ["exec", "tsx", "e2e/reset-db.ts"], { env: env(), stdio: "pipe" });
}

/** Migrates, empties and seeds the e2e database before the run. */
export default function globalSetup() {
  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], { env: env(), stdio: "pipe" });
  resetE2eDatabase();
}
