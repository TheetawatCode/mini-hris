import { execFileSync } from "node:child_process";
import { testDatabaseUrl } from "./test-database-url";

/** Brings the test database up to the latest migration once per run. */
export default function setup() {
  const url = testDatabaseUrl();
  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url, DATABASE_URL_UNPOOLED: url },
    stdio: "pipe",
  });
}
