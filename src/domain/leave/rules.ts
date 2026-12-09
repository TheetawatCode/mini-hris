/**
 * Leave rules (SPEC §3.2): balance, overlap, eligibility by service, locked payroll period,
 * cancellation and status transitions. Pure: "today", holidays and existing leave are passed in.
 */
import { type HalfDay, type LeaveSpan, addMonthsClamped, countLeave, halvesToDays, leaveSlots } from "./days";
import { LeaveRuleError } from "./errors";

export type LeaveStatus = "DRAFT" | "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

export type ExistingLeave = { id: string; status: LeaveStatus; span: LeaveSpan };

/** PENDING holds the days from the moment it is submitted; DRAFT holds nothing. */
const HOLDS_DAYS: ReadonlySet<LeaveStatus> = new Set(["PENDING", "APPROVED"]);

const buddhistDate = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "15 ธ.ค. 2569": a `@db.Date` in Buddhist Era, for messages. */
export const formatThaiDate = (date: Date) => buddhistDate.format(date);

/** "2.5" → "2.5", "3.0" → "3": how day counts read in messages ("คงเหลือ 3 วัน"). */
const showDays = (halves: number) => halvesToDays(halves).replace(/\.0$/, "");

const buddhistYear = (year: number) => year + 543;

/** Entitlement left in `year`, in half-days: entitlement − approved − pending. May go below zero. */
export function remainingHalves(input: {
  entitlementDays: number;
  existing: readonly ExistingLeave[];
  year: number;
  holidays: ReadonlySet<string>;
}): number {
  let used = 0;
  for (const leave of input.existing) {
    if (!HOLDS_DAYS.has(leave.status)) continue;
    used += countLeave(leave.span, input.holidays).byYear.get(input.year) ?? 0;
  }
  return input.entitlementDays * 2 - used;
}

/**
 * Refuses a request that needs more days than are left in any year it touches.
 * Unpaid leave (`paid: false`) is never limited by a balance.
 */
export function checkBalance(input: {
  typeName: string;
  paid: boolean;
  entitlementDays: number;
  existing: readonly ExistingLeave[];
  request: LeaveSpan;
  holidays: ReadonlySet<string>;
}): void {
  if (!input.paid) return;
  for (const [year, needed] of countLeave(input.request, input.holidays).byYear) {
    const left = remainingHalves({ ...input, year });
    if (needed > left) {
      throw new LeaveRuleError(
        "INSUFFICIENT_BALANCE",
        `ยอด${input.typeName}ปี ${buddhistYear(year)} คงเหลือ ${showDays(Math.max(left, 0))} วัน แต่ใบลานี้ใช้ ${showDays(needed)} วัน`,
        "leaveTypeId",
      );
    }
  }
}

/**
 * The first PENDING/APPROVED leave that shares a working half-day with `request`, or null.
 * Compared by half-day: a morning off and an afternoon off on the same day do not overlap.
 */
export function findOverlap(
  request: LeaveSpan,
  existing: readonly ExistingLeave[],
  holidays: ReadonlySet<string>,
): ExistingLeave | null {
  const key = (slot: { day: string; half: HalfDay }) => `${slot.day}:${slot.half}`;
  const wanted = new Set(leaveSlots(request, holidays).map(key));
  for (const leave of existing) {
    if (!HOLDS_DAYS.has(leave.status)) continue;
    if (leaveSlots(leave.span, holidays).some((slot) => wanted.has(key(slot)))) return leave;
  }
  return null;
}

/**
 * Would making `day` (ISO) a holiday, or no longer one, change the working days of `span`?
 * True when the span covers `day` on a weekday; weekends are never working days either way.
 */
export function holidayChangeAffects(span: LeaveSpan, day: string, holidays: ReadonlySet<string>): boolean {
  const without = new Set(holidays);
  without.delete(day);
  return leaveSlots(span, without).some((slot) => slot.day === day);
}

/**
 * Years from `fromYear` on in which PENDING/APPROVED leave already exceeds `entitlementDays`, in
 * ascending order. Used to refuse lowering a leave type's entitlement below what people hold.
 */
export function overdrawnYears(input: {
  entitlementDays: number;
  existing: readonly ExistingLeave[];
  holidays: ReadonlySet<string>;
  fromYear: number;
}): number[] {
  const years = new Set<number>();
  for (const leave of input.existing) {
    if (!HOLDS_DAYS.has(leave.status)) continue;
    for (const year of countLeave(leave.span, input.holidays).byYear.keys()) {
      if (year >= input.fromYear) years.add(year);
    }
  }
  return [...years]
    .toSorted((a, b) => a - b)
    .filter((year) => remainingHalves({ ...input, year }) < 0);
}

/** The first day an employee may take this leave type (start date + minimum service). */
export function eligibleFrom(employeeStart: Date, minServiceMonths: number): Date {
  return addMonthsClamped(employeeStart, minServiceMonths);
}

/**
 * Every day of the leave must fall on or after the eligibility day; a leave that straddles it is
 * refused as a whole. Once eligible, the full `daysPerYear` applies (no pro-rating in v1).
 */
export function checkEligibility(input: {
  typeName: string;
  minServiceMonths: number;
  employeeStart: Date;
  request: LeaveSpan;
}): void {
  const from = eligibleFrom(input.employeeStart, input.minServiceMonths);
  if (input.request.start < from) {
    throw new LeaveRuleError(
      "NOT_YET_ELIGIBLE",
      `มีสิทธิ์${input.typeName}ตั้งแต่ ${formatThaiDate(from)}`,
      "startDate",
    );
  }
}

/** The last day of the month of `latestLockedRun` (the latest APPROVED or LOCKED run), or null when there is none. */
export function lockedThrough(latestLockedRun: { year: number; month: number } | null): Date | null {
  if (!latestLockedRun) return null;
  return new Date(Date.UTC(latestLockedRun.year, latestLockedRun.month, 0));
}

/**
 * Leave with any day in a locked payroll period cannot be created, edited, cancelled or decided
 * (CLAUDE.md rule 4). Earlier months with no run count as locked too, as for salary changes (SPEC §3.1).
 */
export function isInLockedPeriod(span: LeaveSpan, through: Date | null): boolean {
  return through !== null && span.start <= through;
}

/** A draft can always be withdrawn; a submitted or approved leave only before its first day. */
export function canCancel(status: LeaveStatus, start: Date, today: Date): boolean {
  if (status === "DRAFT") return true;
  return HOLDS_DAYS.has(status) && today < start;
}

export type LeaveAction = "edit" | "submit" | "approve" | "reject" | "cancel";

const TRANSITIONS: Record<LeaveAction, { from: readonly LeaveStatus[]; to: LeaveStatus }> = {
  edit: { from: ["DRAFT"], to: "DRAFT" },
  submit: { from: ["DRAFT"], to: "PENDING" },
  approve: { from: ["PENDING"], to: "APPROVED" },
  reject: { from: ["PENDING"], to: "REJECTED" },
  cancel: { from: ["DRAFT", "PENDING", "APPROVED"], to: "CANCELLED" },
};

const STATUS_TH: Record<LeaveStatus, string> = {
  DRAFT: "ฉบับร่าง",
  PENDING: "รออนุมัติ",
  APPROVED: "อนุมัติแล้ว",
  REJECTED: "ไม่อนุมัติ",
  CANCELLED: "ยกเลิกแล้ว",
};

/** The status after `action`, or an error when the request is not in a state that allows it. */
export function assertTransition(from: LeaveStatus, action: LeaveAction): LeaveStatus {
  const rule = TRANSITIONS[action];
  if (!rule.from.includes(from)) {
    throw new LeaveRuleError("INVALID_STATUS", `ใบลานี้อยู่ในสถานะ "${STATUS_TH[from]}" จึงทำรายการนี้ไม่ได้`, "status");
  }
  return rule.to;
}

/** Whether a file must be attached: the type has a threshold and the leave reaches it (in working days). */
export function attachmentRequired(requiresAttachmentAfterDays: number | null, halves: number): boolean {
  return requiresAttachmentAfterDays !== null && halves >= requiresAttachmentAfterDays * 2;
}
