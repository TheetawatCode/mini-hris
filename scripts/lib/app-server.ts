/**
 * Starts the production build (`pnpm build` first) on a throwaway port against the e2e database,
 * wiped and re-seeded, with the demo clock on 15 Dec 2569 like the live demo. Shared by
 * `pnpm lighthouse` and `pnpm screenshots`. No secrets: the seed password is the e2e-only default.
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { e2eDatabaseUrl, e2eSeedPassword } from "../../e2e/database-url";

export const DEMO_TODAY = "2026-12-15";

export type RunningApp = { baseUrl: string; stop: () => Promise<void> };

export async function startApp(port: number): Promise<RunningApp> {
  if (!existsSync(".next/BUILD_ID")) throw new Error("No production build: run `pnpm build` first.");
  const databaseUrl = e2eDatabaseUrl();
  const env = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    DATABASE_URL_UNPOOLED: databaseUrl,
    SEED_USER_PASSWORD: e2eSeedPassword(),
    DEMO_MODE: "true",
    DEMO_TODAY,
    NEXT_TELEMETRY_DISABLED: "1",
  };
  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], { env, stdio: "pipe" });
  execFileSync("pnpm", ["exec", "tsx", "e2e/reset-db.ts"], { env, stdio: "pipe" });

  const server: ChildProcess = spawn("pnpm", ["exec", "next", "start", "-p", String(port)], { env, stdio: "ignore" });
  const baseUrl = `http://localhost:${port}`;
  const stop = async () => {
    server.kill("SIGTERM");
    await new Promise((resolve) => setTimeout(resolve, 300));
  };
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      if ((await fetch(`${baseUrl}/login`)).ok) return { baseUrl, stop };
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await stop();
  throw new Error(`The app did not answer on ${baseUrl} within 30 s.`);
}
