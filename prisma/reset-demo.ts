/** pnpm db:reset-demo: wipes every row of the demo database, then seeds it again. */
import { pathToFileURL } from "node:url";
import type { PrismaClient } from "../src/server/db/generated/client";
import { runSeedCli, seedDatabase } from "./seed";
import { truncateAll } from "./truncate";

export async function resetDemo(
  db: PrismaClient,
  options: { password: string },
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  if (env.DEMO_MODE !== "true") {
    throw new Error('db:reset-demo deletes all data, so it runs only with DEMO_MODE="true".');
  }
  await truncateAll(db);
  await seedDatabase(db, options);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await runSeedCli(resetDemo, "Deleted all data and seeded");
}
