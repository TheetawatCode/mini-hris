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

const withDb = async <T>(task: (db: PrismaClient) => Promise<T>) => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: e2eDatabaseUrl() }) });
  try {
    return await task(db);
  } finally {
    await db.$disconnect();
  }
};

/** Leave rows written directly, with fixed ids, for the calendar visibility spec. */
export function putLeave(rows: { id: string; code: string; type: string; date: string; status: "APPROVED" | "PENDING" }[]) {
  return withDb(async (db) => {
    await db.leaveRequest.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });
    for (const row of rows) {
      const employee = await db.employee.findUniqueOrThrow({ where: { code: row.code } });
      const type = await db.leaveType.findUniqueOrThrow({ where: { code: row.type } });
      const date = new Date(`${row.date}T00:00:00.000Z`);
      await db.leaveRequest.create({
        data: { id: row.id, employeeId: employee.id, leaveTypeId: type.id, startDate: date, endDate: date, workingDays: "1", reason: "ทดสอบปฏิทิน", status: row.status },
      });
    }
  });
}

export function removeLeave(ids: string[]) {
  return withDb((db) => db.leaveRequest.deleteMany({ where: { id: { in: ids } } }));
}

/** Holidays a spec adds, removed so a retry starts clean. */
export function removeHolidays(dates: string[]) {
  return withDb((db) =>
    db.holiday.deleteMany({ where: { date: { in: dates.map((date) => new Date(`${date}T00:00:00.000Z`)) } } }),
  );
}

/** Switches a leave type on or off directly, to put it back after a spec that turns it off. */
export function setLeaveTypeActive(code: string, active: boolean) {
  return withDb((db) => db.leaveType.update({ where: { code }, data: { active } }));
}
