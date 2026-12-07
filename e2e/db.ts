import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/server/db/generated/client";
import { e2eDatabaseUrl } from "./database-url";

/**
 * Direct access to the e2e database, only to put a spec's own data back to a known state, so a retry
 * or a repeat does not trip over what the previous attempt left (overlap, balance).
 */
export async function deleteLeaveOf(email: string, leaveTypeCode?: string) {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: e2eDatabaseUrl() }) });
  try {
    await db.leaveRequest.deleteMany({
      where: { employee: { email }, ...(leaveTypeCode ? { leaveType: { code: leaveTypeCode } } : {}) },
    });
  } finally {
    await db.$disconnect();
  }
}
