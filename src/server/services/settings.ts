/**
 * Settings (SPEC §3.2, §7 /hr/settings), HR only: leave types and holidays.
 *
 * - Every function checks src/server/auth/policy.ts; every write records an AuditLog row in the same
 *   transaction.
 * - Nothing here recounts leave. A change that would alter the working days of PENDING or APPROVED leave,
 *   or what a closed payroll month paid, is refused with the requests it would affect.
 * - Payroll is closed up to the end of the latest APPROVED or LOCKED month (as for leave and salaries).
 */
import { type HalfDay, type LeaveSpan, halvesToDays } from "@/domain/leave/days";
import {
  type ExistingLeave,
  type LeaveStatus,
  formatThaiDate,
  holidayChangeAffects,
  lockedThrough,
  overdrawnYears,
  remainingHalves,
} from "@/domain/leave/rules";
import type { Actor } from "@/server/auth/actor";
import { assertAllowed, canManageSettings } from "@/server/auth/policy";
import { Prisma, type PrismaClient } from "@/server/db/generated/client";
import { parseInput } from "./employee-schema";
import { NotFoundError, ValidationError } from "./errors";
import { LEAVE_TYPE_FIELDS } from "./leave-type-fields";
import { lockHolidaysExclusive } from "./locks";
import { holidaySchema, leaveTypeSchema } from "./settings-schema";

type Tx = Prisma.TransactionClient;
type Db = PrismaClient | Tx;

export const HOLIDAY_MONTH_LOCKED = "เดือนนี้ปิดรอบเงินเดือนแล้ว เพิ่ม แก้ไข หรือลบวันหยุดในเดือนนี้ไม่ได้";
export const HOLIDAY_HAS_LEAVE =
  "มีใบลาที่รออนุมัติหรืออนุมัติแล้วทับวันนี้ การเปลี่ยนวันหยุดจะทำให้จำนวนวันลาเปลี่ยน ให้ผู้ยื่นยกเลิกใบลาก่อน";
export const HOLIDAY_DUPLICATE = "มีวันหยุดในวันนี้แล้ว";
export const PAID_LOCKED =
  "เปลี่ยน \"รับค่าจ้าง\" ไม่ได้ เพราะมีใบลาประเภทนี้ในเดือนที่ปิดรอบเงินเดือนแล้ว ยอดหักเงินเดือนที่ปิดไปแล้วจะไม่ตรง";
export const DAYS_BELOW_HELD = "สิทธิ์ต่อปีต่ำกว่าวันลาที่พนักงานใช้หรือรออนุมัติแล้ว";
export const TYPE_HAS_LEAVE = "มีใบลาประเภทนี้แล้ว ลบไม่ได้ ให้ปิดใช้งานแทน";

const iso = (date: Date) => date.toISOString().slice(0, 10);
const STATUS_WORD: Partial<Record<LeaveStatus, string>> = { PENDING: "รออนุมัติ", APPROVED: "อนุมัติแล้ว" };
const HOLDS: LeaveStatus[] = ["PENDING", "APPROVED"];

type LeaveRow = {
  id: string;
  status: LeaveStatus;
  startDate: Date;
  endDate: Date;
  startHalf: HalfDay | null;
  endHalf: HalfDay | null;
};

const spanOf = (row: LeaveRow): LeaveSpan => ({
  start: row.startDate,
  end: row.endDate,
  startHalf: row.startHalf,
  endHalf: row.endHalf,
});
const toExisting = (row: LeaveRow): ExistingLeave => ({ id: row.id, status: row.status, span: spanOf(row) });

const leaveSelect = {
  id: true,
  status: true,
  startDate: true,
  endDate: true,
  startHalf: true,
  endHalf: true,
  employee: { select: { code: true, firstNameTh: true, lastNameTh: true } },
  leaveType: { select: { nameTh: true } },
} as const;

type DescribedLeave = LeaveRow & {
  employee: { code: string; firstNameTh: string; lastNameTh: string };
  leaveType: { nameTh: string };
};

/** "ทดสอบ สมมติ (E001) · ลาพักร้อน · 21 ธ.ค. 2569 – 22 ธ.ค. 2569 · รออนุมัติ" */
function describeLeave(row: DescribedLeave): string {
  const dates =
    row.startDate.getTime() === row.endDate.getTime()
      ? formatThaiDate(row.startDate)
      : `${formatThaiDate(row.startDate)} – ${formatThaiDate(row.endDate)}`;
  const who = `${row.employee.firstNameTh} ${row.employee.lastNameTh} (${row.employee.code})`;
  return `${who} · ${row.leaveType.nameTh} · ${dates} · ${STATUS_WORD[row.status] ?? row.status}`;
}

function audit(
  tx: Tx,
  actor: Actor,
  action: string,
  entity: "LeaveType" | "Holiday",
  entityId: string,
  before: Prisma.InputJsonValue | null,
  after: Prisma.InputJsonValue | null,
) {
  return tx.auditLog.create({
    data: {
      actorId: actor.userId,
      action,
      entity,
      entityId,
      before: before ?? Prisma.DbNull,
      after: after ?? Prisma.DbNull,
    },
  });
}

/**
 * The last day of the latest APPROVED or LOCKED month, or null. FOR SHARE on every run: a run being
 * approved or locked right now waits for this transaction, or this one waits for it.
 */
async function closedThrough(tx: Tx): Promise<Date | null> {
  const runs = await tx.$queryRaw<{ year: number; month: number; status: string }[]>`
    SELECT "year", "month", "status"::text AS "status" FROM "PayrollRun"
    ORDER BY "year" DESC, "month" DESC
    FOR SHARE`;
  return lockedThrough(runs.find((run) => run.status === "APPROVED" || run.status === "LOCKED") ?? null);
}

async function readClosedThrough(db: Db): Promise<Date | null> {
  const run = await db.payrollRun.findFirst({
    where: { status: { in: ["APPROVED", "LOCKED"] } },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    select: { year: true, month: true },
  });
  return lockedThrough(run);
}

// ------------------------------------------------------------------------------------------- reads

/** /hr/settings: every leave type, and the holidays of `year` (Gregorian), with what may be changed. */
export async function getSettings(db: PrismaClient, actor: Actor, year: number) {
  assertAllowed(canManageSettings(actor));
  const [types, holidays, through, years, holidayCount] = await Promise.all([
    db.leaveType.findMany({
      orderBy: { code: "asc" },
      select: { ...LEAVE_TYPE_FIELDS, _count: { select: { leaveRequests: true } } },
    }),
    db.holiday.findMany({
      where: { date: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } },
      orderBy: { date: "asc" },
    }),
    readClosedThrough(db),
    db.$queryRaw<{ year: number }[]>`SELECT DISTINCT EXTRACT(YEAR FROM "date")::int AS "year" FROM "Holiday"`,
    db.holiday.count(),
  ]);
  const order = ["VACATION", "SICK", "PERSONAL", "UNPAID"];
  types.sort((a, b) => (order.indexOf(a.code) + 1 || 99) - (order.indexOf(b.code) + 1 || 99));
  return {
    leaveTypes: types.map(({ _count, ...type }) => ({ ...type, requestCount: _count.leaveRequests })),
    holidays: holidays.map((row) => ({ ...row, locked: through !== null && row.date <= through })),
    closedThrough: through,
    holidayYears: years.map((row) => row.year),
    holidayCount,
  };
}

// ------------------------------------------------------------------------------------ leave types

type LeaveTypeFields = ReturnType<typeof leaveTypeSchema.parse>;

const typeSnapshot = (row: LeaveTypeFields & { active: boolean }) => ({
  nameTh: row.nameTh,
  daysPerYear: row.daysPerYear,
  paid: row.paid,
  minServiceMonths: row.minServiceMonths,
  requiresAttachmentAfterDays: row.requiresAttachmentAfterDays,
  active: row.active,
});

/** Locks the type row: leave writes read it FOR SHARE, so they wait for this change, or it for them. */
async function lockLeaveType(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "LeaveType" WHERE "id" = ${id} FOR UPDATE`;
  const row = await tx.leaveType.findUnique({ where: { id }, select: LEAVE_TYPE_FIELDS });
  if (!row) throw new NotFoundError("ไม่พบประเภทการลา");
  return row;
}

/**
 * Edits a leave type. Refused, with the affected requests or people, when:
 * - `paid` changes and the type has PENDING/APPROVED leave in a closed payroll month;
 * - the entitlement (of a paid type) drops below what someone holds in `today`'s year or later.
 */
export async function updateLeaveType(db: PrismaClient, actor: Actor, id: string, input: unknown, today: Date) {
  assertAllowed(canManageSettings(actor));
  const form = parseInput(leaveTypeSchema, input);

  await db.$transaction(async (tx) => {
    const before = await lockLeaveType(tx, id);

    if (form.paid !== before.paid) {
      const through = await closedThrough(tx);
      const closed = through
        ? await tx.leaveRequest.findMany({
            where: { leaveTypeId: id, status: { in: HOLDS }, startDate: { lte: through } },
            orderBy: { startDate: "asc" },
            select: leaveSelect,
          })
        : [];
      if (closed.length) throw new ValidationError({ paid: PAID_LOCKED }, closed.map(describeLeave));
    }

    if (form.paid && form.daysPerYear < before.daysPerYear) {
      const fromYear = today.getUTCFullYear();
      const held = await tx.leaveRequest.findMany({
        where: { leaveTypeId: id, status: { in: HOLDS }, endDate: { gte: new Date(Date.UTC(fromYear, 0, 1)) } },
        orderBy: [{ employeeId: "asc" }, { startDate: "asc" }],
        select: leaveSelect,
      });
      const holidays = await loadHolidays(tx);
      const byEmployee = Map.groupBy(held, (row) => row.employee.code);
      const details: string[] = [];
      for (const rows of byEmployee.values()) {
        const existing = rows.map(toExisting);
        for (const year of overdrawnYears({ entitlementDays: form.daysPerYear, existing, holidays, fromYear })) {
          const used = form.daysPerYear * 2 - remainingHalves({ entitlementDays: form.daysPerYear, existing, year, holidays });
          const { firstNameTh, lastNameTh, code } = rows[0]!.employee;
          details.push(
            `${firstNameTh} ${lastNameTh} (${code}) · ปี ${year + 543} ใช้หรือรออนุมัติแล้ว ${halvesToDays(used).replace(/\.0$/, "")} วัน`,
          );
        }
      }
      if (details.length) throw new ValidationError({ daysPerYear: DAYS_BELOW_HELD }, details);
    }

    const after = await tx.leaveType.update({ where: { id }, data: form });
    await audit(tx, actor, "leaveType.update", "LeaveType", id, typeSnapshot(before), typeSnapshot(after));
  });
}

/**
 * Turns a leave type off (no new drafts or submissions) or back on. Existing requests, balances and
 * decisions on pending requests are not affected.
 */
export async function setLeaveTypeActive(db: PrismaClient, actor: Actor, id: string, active: boolean) {
  assertAllowed(canManageSettings(actor));
  await db.$transaction(async (tx) => {
    const before = await lockLeaveType(tx, id);
    if (before.active === active) return;
    await tx.leaveType.update({ where: { id }, data: { active } });
    await audit(
      tx,
      actor,
      active ? "leaveType.activate" : "leaveType.deactivate",
      "LeaveType",
      id,
      { active: before.active },
      { active },
    );
  });
}

/** Deletes a leave type that has never been used, by any request in any status. */
export async function deleteLeaveType(db: PrismaClient, actor: Actor, id: string) {
  assertAllowed(canManageSettings(actor));
  await db.$transaction(async (tx) => {
    const before = await lockLeaveType(tx, id);
    if ((await tx.leaveRequest.count({ where: { leaveTypeId: id } })) > 0) {
      throw new ValidationError({ form: TYPE_HAS_LEAVE });
    }
    await tx.leaveType.delete({ where: { id } });
    await audit(tx, actor, "leaveType.delete", "LeaveType", id, { code: before.code, ...typeSnapshot(before) }, null);
  });
}

// --------------------------------------------------------------------------------------- holidays

async function loadHolidays(db: Db): Promise<Set<string>> {
  const rows = await db.holiday.findMany({ select: { date: true } });
  return new Set(rows.map((row) => iso(row.date)));
}

/**
 * Refuses when `date` is in a closed payroll month, or when making it a holiday (or no longer one)
 * would change the working days of a PENDING or APPROVED request. `holidays` is the current set.
 */
async function assertHolidayChangeAllowed(
  tx: Tx,
  date: Date,
  holidays: ReadonlySet<string>,
  through: Date | null,
  field: string,
) {
  if (through !== null && date <= through) throw new ValidationError({ [field]: HOLIDAY_MONTH_LOCKED });
  const covering = await tx.leaveRequest.findMany({
    where: { status: { in: HOLDS }, startDate: { lte: date }, endDate: { gte: date } },
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
    select: leaveSelect,
  });
  const affected = covering.filter((row) => holidayChangeAffects(spanOf(row), iso(date), holidays));
  if (affected.length) throw new ValidationError({ [field]: HOLIDAY_HAS_LEAVE }, affected.map(describeLeave));
}

/** Holiday writes run one at a time, and leave writes wait for them (see locks.ts). */
async function holidayWrite<T>(db: PrismaClient, work: (tx: Tx, holidays: Set<string>, through: Date | null) => Promise<T>) {
  return db.$transaction(async (tx) => {
    await lockHolidaysExclusive(tx);
    const through = await closedThrough(tx);
    return work(tx, await loadHolidays(tx), through);
  });
}

const holidaySnapshot = (row: { date: Date; nameTh: string }) => ({ date: iso(row.date), nameTh: row.nameTh });

export async function createHoliday(db: PrismaClient, actor: Actor, input: unknown) {
  assertAllowed(canManageSettings(actor));
  const form = parseInput(holidaySchema, input);
  return holidayWrite(db, async (tx, holidays, through) => {
    if (holidays.has(iso(form.date))) throw new ValidationError({ date: HOLIDAY_DUPLICATE });
    await assertHolidayChangeAllowed(tx, form.date, holidays, through, "date");
    const row = await tx.holiday.create({ data: form });
    await audit(tx, actor, "holiday.create", "Holiday", row.id, null, holidaySnapshot(row));
    return { id: row.id };
  });
}

/**
 * Renames or moves a holiday. Both the old and the new day must be in open months; a move is checked
 * against leave on both days, a rename (same day) changes no working days.
 */
export async function updateHoliday(db: PrismaClient, actor: Actor, id: string, input: unknown) {
  assertAllowed(canManageSettings(actor));
  const form = parseInput(holidaySchema, input);
  await holidayWrite(db, async (tx, holidays, through) => {
    const before = await tx.holiday.findUnique({ where: { id } });
    if (!before) throw new NotFoundError("ไม่พบวันหยุด");
    if (through !== null && before.date <= through) throw new ValidationError({ form: HOLIDAY_MONTH_LOCKED });
    const moved = before.date.getTime() !== form.date.getTime();
    if (moved) {
      if (holidays.has(iso(form.date))) throw new ValidationError({ date: HOLIDAY_DUPLICATE });
      await assertHolidayChangeAllowed(tx, before.date, holidays, through, "form");
      await assertHolidayChangeAllowed(tx, form.date, holidays, through, "date");
    }
    const after = await tx.holiday.update({ where: { id }, data: form });
    await audit(tx, actor, "holiday.update", "Holiday", id, holidaySnapshot(before), holidaySnapshot(after));
  });
}

export async function deleteHoliday(db: PrismaClient, actor: Actor, id: string) {
  assertAllowed(canManageSettings(actor));
  await holidayWrite(db, async (tx, holidays, through) => {
    const before = await tx.holiday.findUnique({ where: { id } });
    if (!before) throw new NotFoundError("ไม่พบวันหยุด");
    await assertHolidayChangeAllowed(tx, before.date, holidays, through, "form");
    await tx.holiday.delete({ where: { id } });
    await audit(tx, actor, "holiday.delete", "Holiday", id, holidaySnapshot(before), null);
  });
}
