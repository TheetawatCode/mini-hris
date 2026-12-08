import type { PrismaClient } from "../src/server/db/generated/client";

/**
 * Empties every table. TRUNCATE skips row-level triggers, so it also removes LOCKED payroll rows:
 * only for throwaway data (tests, e2e, the demo database).
 */
export async function truncateAll(db: PrismaClient): Promise<void> {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map(({ tablename }) => `"public"."${tablename}"`).join(", ");
  await db.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}
