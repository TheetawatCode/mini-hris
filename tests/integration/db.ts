import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeEach } from "vitest";
import { truncateAll } from "../../prisma/truncate";
import { PrismaClient } from "@/server/db/generated/client";
import { testDatabaseUrl } from "./test-database-url";

export const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });

export const resetDb = () => truncateAll(db);

/** Call at the top of every integration test file. */
export function setupTestDb(): void {
  beforeEach(resetDb);
  afterAll(() => db.$disconnect());
}
