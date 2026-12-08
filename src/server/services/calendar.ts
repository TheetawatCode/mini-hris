/**
 * Team calendar reads (SPEC §3.2). Who appears and whether the leave type is included are decided here,
 * from src/server/auth/policy.ts: what a role may not see is never sent to the page. Reasons and
 * attachments are never part of the calendar.
 */
import { type HalfDay, isoDay, leaveSlots } from "@/domain/leave/days";
import { firstDayOf, lastDayOf, type YearMonth } from "@/domain/payroll/run";
import type { Actor } from "@/server/auth/actor";
import { calendarScope, canSeeLeaveTypeOnCalendar } from "@/server/auth/policy";
import type { Prisma, PrismaClient } from "@/server/db/generated/client";

export type CalendarEntry = {
  leaveId: string;
  employeeId: string;
  name: string;
  /** Null: the whole day. */
  half: HalfDay | null;
  status: "APPROVED" | "PENDING";
  /** Null when the viewer only gets to see "ลา". */
  typeName: string | null;
};

export type CalendarDay = {
  date: Date;
  weekend: boolean;
  holiday: string | null;
  entries: CalendarEntry[];
};

async function scopeFilter(db: PrismaClient, actor: Actor): Promise<Prisma.EmployeeWhereInput | null> {
  const scope = calendarScope(actor);
  if (scope.kind === "all") return {};
  if (scope.kind === "none") return null;
  if (scope.kind === "team") return { OR: [{ id: scope.employeeId }, { managerId: scope.employeeId }] };
  const own = await db.employee.findUniqueOrThrow({ where: { id: scope.employeeId }, select: { departmentId: true } });
  return { departmentId: own.departmentId };
}

/** Every day from `first` to `last`, with its holiday and the approved or pending leave the actor may see. */
export async function getCalendarDays(db: PrismaClient, actor: Actor, first: Date, last: Date): Promise<CalendarDay[]> {
  const employee = await scopeFilter(db, actor);
  const [holidayRows, leaves] = await Promise.all([
    // All holidays: a leave that starts before `first` skips those too.
    db.holiday.findMany({ select: { date: true, nameTh: true } }),
    employee === null
      ? Promise.resolve([])
      : db.leaveRequest.findMany({
          where: { status: { in: ["APPROVED", "PENDING"] }, startDate: { lte: last }, endDate: { gte: first }, employee },
          orderBy: [{ employee: { code: "asc" } }, { startDate: "asc" }, { startHalf: "desc" }],
          select: {
            id: true,
            employeeId: true,
            startDate: true,
            endDate: true,
            startHalf: true,
            endHalf: true,
            status: true,
            leaveType: { select: { nameTh: true } },
            employee: { select: { firstNameTh: true, lastNameTh: true } },
          },
        }),
  ]);
  const holidays = new Map(holidayRows.map((row) => [isoDay(row.date), row.nameTh]));
  const holidaySet = new Set(holidays.keys());
  const showType = canSeeLeaveTypeOnCalendar(actor);

  const byDay = new Map<string, CalendarEntry[]>();
  for (const leave of leaves) {
    const span = { start: leave.startDate, end: leave.endDate, startHalf: leave.startHalf, endHalf: leave.endHalf };
    const halves = new Map<string, HalfDay[]>();
    for (const slot of leaveSlots(span, holidaySet)) halves.set(slot.day, [...(halves.get(slot.day) ?? []), slot.half]);
    for (const [day, parts] of halves) {
      const entry: CalendarEntry = {
        leaveId: leave.id,
        employeeId: leave.employeeId,
        name: `${leave.employee.firstNameTh} ${leave.employee.lastNameTh}`,
        half: parts.length === 1 ? parts[0]! : null,
        status: leave.status === "APPROVED" ? "APPROVED" : "PENDING",
        typeName: showType ? leave.leaveType.nameTh : null,
      };
      byDay.set(day, [...(byDay.get(day) ?? []), entry]);
    }
  }

  const days: CalendarDay[] = [];
  for (const date = new Date(first); date <= last; date.setUTCDate(date.getUTCDate() + 1)) {
    const iso = isoDay(date);
    const weekday = date.getUTCDay();
    days.push({
      date: new Date(date),
      weekend: weekday === 0 || weekday === 6,
      holiday: holidays.get(iso) ?? null,
      entries: byDay.get(iso) ?? [],
    });
  }
  return days;
}

export function getTeamCalendar(db: PrismaClient, actor: Actor, month: YearMonth) {
  return getCalendarDays(db, actor, firstDayOf(month), lastDayOf(month));
}
