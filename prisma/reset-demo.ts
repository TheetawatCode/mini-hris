/**
 * pnpm db:reset-demo: wipes every row of the demo database, then seeds it again.
 * Needs DEMO_MODE="true", and a local DATABASE_URL unless ALLOW_REMOTE_RESET=yes (deployed demo cron).
 */
import { pathToFileURL } from "node:url";
import type { PrismaClient } from "../src/server/db/generated/client";
import { assertResetAllowed, resetTarget } from "./reset-target";
import { runSeedCli, seedDatabase } from "./seed";
import { truncateAll } from "./truncate";

export async function resetDemo(
  db: PrismaClient,
  options: { password: string },
  env: Record<string, string | undefined> = process.env,
  log: (message: string) => void = console.log,
): Promise<void> {
  if (env.DEMO_MODE !== "true") {
    throw new Error('db:reset-demo deletes all data, so it runs only with DEMO_MODE="true".');
  }
  // env.DATABASE_URL is the URL `db` was opened with (runSeedCli).
  const target = resetTarget(env.DATABASE_URL);
  assertResetAllowed(target, env);
  log(`db:reset-demo: deleting all data on host "${target.host}", database "${target.database}"`);
  await truncateAll(db);
  try {
    await seedDatabase(db, options);
  } catch (error) {
    // Wiping and seeding are not one transaction (the seed runs the real services, each with its own),
    // so a failure here leaves a half-seeded database. Say so, and how to fix it, before the stack trace.
    log("db:reset-demo FAILED after the data was deleted: the database is only partly seeded. Run it again.");
    throw error;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await runSeedCli(resetDemo, "Deleted all data and seeded");
}
