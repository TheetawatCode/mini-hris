import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeEach } from "vitest";
import { PrismaClient } from "@/server/db/generated/client";
import { testDatabaseUrl } from "./test-database-url";

export const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });

/**
 * Empties every table. TRUNCATE skips row-level triggers, so LOCKED payroll rows
 * from a previous test do not block the reset.
 */
export async function resetDb(): Promise<void> {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map(({ tablename }) => `"public"."${tablename}"`).join(", ");
  await db.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}

/** Call at the top of every integration test file. */
export function setupTestDb(): void {
  beforeEach(resetDb);
  afterAll(() => db.$disconnect());
}
