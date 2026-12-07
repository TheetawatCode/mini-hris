import { execFileSync } from "node:child_process";
import { e2eDatabaseUrl } from "./database-url";

/** Migrates, empties and seeds the e2e database before the run. */
export default function globalSetup() {
  const env = {
    ...process.env,
    DATABASE_URL: e2eDatabaseUrl(),
    // Specs sign in with the demo buttons, so the password is never needed.
    SEED_USER_PASSWORD: process.env.SEED_USER_PASSWORD || "e2e-only-password",
  };
  for (const args of [
    ["prisma", "migrate", "deploy"],
    ["tsx", "e2e/reset-db.ts"],
  ]) {
    execFileSync("pnpm", ["exec", ...args], { env, stdio: "pipe" });
  }
}
