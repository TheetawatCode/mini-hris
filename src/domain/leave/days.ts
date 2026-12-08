/**
 * Working-day arithmetic for leave (SPEC §3.2). Pure: holidays and dates come in as arguments.
 *
 * Dates are `@db.Date` values: UTC midnight of an Asia/Bangkok calendar day, so all calendar maths
 * here uses the UTC getters. Amounts are counted in **half-days** (integers) so no float ever
 * touches a leave balance; `halvesToDays` turns them into the one-decimal string the DB stores.
 */
import { LeaveRuleError } from "./errors";

export type HalfDay = "MORNING" | "AFTERNOON";

/**
 * A leave period. One day: `startHalf` is that day's half (null = full day), `endHalf` is null.
 * Several days: `startHalf` may only be AFTERNOON (starts at noon), `endHalf` only MORNING (ends at noon).
 */
export type LeaveSpan = {
  start: Date;
  end: Date;
  startHalf: HalfDay | null;
  endHalf: HalfDay | null;
};

export type LeaveSlot = { day: string; half: HalfDay };

const DAY_MS = 24 * 60 * 60 * 1000;
/** Longest request accepted; also bounds the loops below. */
const MAX_SPAN_DAYS = 366;

export const isoDay = (date: Date) => date.toISOString().slice(0, 10);

const isWeekend = (date: Date) => date.getUTCDay() === 0 || date.getUTCDay() === 6;

/** The halves of `date` the span covers, before weekends and holidays are removed. */
function halvesOn(span: LeaveSpan, date: Date): HalfDay[] {
  const t = date.getTime();
  const isStart = t === span.start.getTime();
  const isEnd = t === span.end.getTime();
  if (isStart && isEnd) return span.startHalf ? [span.startHalf] : ["MORNING", "AFTERNOON"];
  if (isStart && span.startHalf === "AFTERNOON") return ["AFTERNOON"];
  if (isEnd && span.endHalf === "MORNING") return ["MORNING"];
  return ["MORNING", "AFTERNOON"];
}

/** Every working half-day the span covers, in date order. Skips Sat–Sun and `holidays` (ISO days). */
export function leaveSlots(span: LeaveSpan, holidays: ReadonlySet<string>): LeaveSlot[] {
  const slots: LeaveSlot[] = [];
  for (let t = span.start.getTime(); t <= span.end.getTime(); t += DAY_MS) {
    const date = new Date(t);
    const day = isoDay(date);
    if (isWeekend(date) || holidays.has(day)) continue;
    for (const half of halvesOn(span, date)) slots.push({ day, half });
  }
  return slots;
}

/** Half-days in total and per calendar year (a leave over New Year is charged to each year). */
export function countLeave(span: LeaveSpan, holidays: ReadonlySet<string>) {
  const byYear = new Map<number, number>();
  const slots = leaveSlots(span, holidays);
  for (const { day } of slots) {
    const year = Number(day.slice(0, 4));
    byYear.set(year, (byYear.get(year) ?? 0) + 1);
  }
  return { halves: slots.length, byYear };
}

/** Working half-days of `span` that fall in `month` (1–12) of `year`. A leave over a month end is split. */
export function halvesInMonth(span: LeaveSpan, holidays: ReadonlySet<string>, year: number, month: number): number {
  const prefix = `${year}-${String(month).padStart(2, "0")}-`;
  return leaveSlots(span, holidays).filter(({ day }) => day.startsWith(prefix)).length;
}

/** Checks the shape of a request and that it covers at least one working half-day. */
export function validateSpan(span: LeaveSpan, holidays: ReadonlySet<string>) {
  if (span.end < span.start) {
    throw new LeaveRuleError("END_BEFORE_START", "วันสิ้นสุดต้องไม่ก่อนวันเริ่มลา", "endDate");
  }
  if ((span.end.getTime() - span.start.getTime()) / DAY_MS >= MAX_SPAN_DAYS) {
    throw new LeaveRuleError("TOO_LONG", "ยื่นใบลาได้ครั้งละไม่เกิน 1 ปี", "endDate");
  }
  if (span.start.getTime() === span.end.getTime()) {
    if (span.endHalf !== null) {
      throw new LeaveRuleError("BAD_HALF", "ลาวันเดียว เลือกช่วงเวลาที่ช่องวันเริ่มลาเท่านั้น", "endHalf");
    }
  } else {
    if (span.startHalf === "MORNING") {
      throw new LeaveRuleError("BAD_HALF", "ลาหลายวัน วันแรกเลือกได้เฉพาะเต็มวันหรือครึ่งบ่าย", "startHalf");
    }
    if (span.endHalf === "AFTERNOON") {
      throw new LeaveRuleError("BAD_HALF", "ลาหลายวัน วันสุดท้ายเลือกได้เฉพาะเต็มวันหรือครึ่งเช้า", "endHalf");
    }
  }
  const count = countLeave(span, holidays);
  if (count.halves === 0) {
    throw new LeaveRuleError("NO_WORKING_DAYS", "ช่วงที่เลือกไม่มีวันทำงาน", "startDate");
  }
  return count;
}

/** 5 → "2.5". The DB column is Decimal(4,1). */
export function halvesToDays(halves: number): string {
  if (!Number.isInteger(halves) || halves < 0) throw new RangeError(`Bad half-day count: ${halves}`);
  return `${Math.floor(halves / 2)}.${halves % 2 === 0 ? "0" : "5"}`;
}

/** "2.5" (or Prisma's Decimal#toString()) → 5. Anything that is not a whole or half day is an error. */
export function daysToHalves(days: string): number {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(days);
  if (!match) throw new RangeError(`Bad day count: "${days}"`);
  const [, sign, whole, fraction = ""] = match;
  const tenths = fraction.replace(/0+$/, "");
  if (tenths !== "" && tenths !== "5") throw new RangeError(`Not a whole or half day: "${days}"`);
  const halves = Number(whole) * 2 + (tenths === "5" ? 1 : 0);
  return sign ? -halves : halves;
}

/** `months` after `date`; when that month is shorter, the last day of it (29 Feb + 12 → 28 Feb). */
export function addMonthsClamped(date: Date, months: number): Date {
  const total = date.getUTCMonth() + months;
  const year = date.getUTCFullYear() + Math.floor(total / 12);
  const month = total % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay)));
}
