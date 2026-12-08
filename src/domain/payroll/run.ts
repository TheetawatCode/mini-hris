/**
 * Payroll run rules (SPEC §3.3). Pure: runs, dates and config come in as arguments.
 *
 * `year` of a run is the Gregorian year (2026); the tax year for config is year + 543 (2569).
 * Dates are `@db.Date` values (UTC midnight of a Bangkok calendar day), so maths uses UTC getters.
 * Money is only ever computed by `calculateMonth` (engine.ts); this file only feeds it and checks its output.
 */
import { formatBaht } from "../money";
import type { PayrollConfig } from "./config";
import { type MonthResult, type YearToDate, calculateMonth } from "./engine";

export type RunStatus = "DRAFT" | "CALCULATED" | "APPROVED" | "LOCKED";
export type RunAction = "calculate" | "approve" | "lock";
export type YearMonth = { readonly year: number; readonly month: number };

export type PayrollRuleCode = "INVALID_TRANSITION" | "RUN_OPEN" | "MONTH_NOT_STARTED" | "NEGATIVE_NET";

/** A payroll rule was broken. `message` is Thai and shown to the user. */
export class PayrollRuleError extends Error {
  constructor(
    readonly code: PayrollRuleCode,
    message: string,
  ) {
    super(message);
    this.name = "PayrollRuleError";
  }
}

const BUDDHIST_ERA_OFFSET = 543;

/** 2026 → 2569, the key of src/domain/payroll/config. */
export const taxYearOf = (year: number) => year + BUDDHIST_ERA_OFFSET;

const TRANSITIONS: Record<RunAction, { from: readonly RunStatus[]; to: RunStatus }> = {
  // Recalculate as often as needed until the run is approved.
  calculate: { from: ["DRAFT", "CALCULATED"], to: "CALCULATED" },
  approve: { from: ["CALCULATED"], to: "APPROVED" },
  lock: { from: ["APPROVED"], to: "LOCKED" },
};

const ACTION_TH: Record<RunAction, string> = { calculate: "คำนวณ", approve: "อนุมัติ", lock: "ปิดรอบ" };

/** The status after `action`, or PayrollRuleError when `from` does not allow it (e.g. DRAFT → lock). */
export function assertRunTransition(from: RunStatus, action: RunAction): RunStatus {
  const rule = TRANSITIONS[action];
  if (!rule.from.includes(from)) {
    throw new PayrollRuleError("INVALID_TRANSITION", `${ACTION_TH[action]}รอบเงินเดือนในสถานะนี้ไม่ได้`);
  }
  return rule.to;
}

export const firstDayOf = ({ year, month }: YearMonth) => new Date(Date.UTC(year, month - 1, 1));
export const lastDayOf = ({ year, month }: YearMonth) => new Date(Date.UTC(year, month, 0));

const compare = (a: YearMonth, b: YearMonth) => a.year - b.year || a.month - b.month;

/**
 * The one month a new run may be created for: January of `today`'s year when there are no runs,
 * otherwise the month after the latest run. Never skips a month, so a run of month m always follows a
 * LOCKED run of m − 1 (and January follows a LOCKED December when the previous year had runs).
 * Refuses while any run is not LOCKED, or before the first day of that month (business today, A7).
 */
export function nextRunMonth(runs: readonly (YearMonth & { status: RunStatus })[], today: Date): YearMonth {
  if (runs.some((run) => run.status !== "LOCKED")) {
    throw new PayrollRuleError("RUN_OPEN", "มีรอบเงินเดือนที่ยังไม่ปิดรอบ ปิดรอบนั้นก่อนสร้างรอบถัดไป");
  }
  const latest = runs.toSorted(compare).at(-1);
  const next = !latest
    ? { year: today.getUTCFullYear(), month: 1 }
    : latest.month === 12
      ? { year: latest.year + 1, month: 1 }
      : { year: latest.year, month: latest.month + 1 };
  if (today < firstDayOf(next)) {
    throw new PayrollRuleError("MONTH_NOT_STARTED", "สร้างรอบเงินเดือนได้ตั้งแต่วันที่ 1 ของเดือนนั้น");
  }
  return next;
}

type Employment = { readonly startDate: Date; readonly endDate: Date | null };

/** Employed on at least one day of the month. Such an employee gets a full month's payslip (A6). */
export function isActiveInMonth(employee: Employment, ym: YearMonth): boolean {
  return employee.startDate <= lastDayOf(ym) && (employee.endDate === null || employee.endDate >= firstDayOf(ym));
}

/** Started after the 1st or left before the last day of this month: paid in full, not pro-rated (A6). */
export function isPartMonth(employee: Employment, ym: YearMonth): boolean {
  const first = firstDayOf(ym);
  const last = lastDayOf(ym);
  return (
    (employee.startDate > first && employee.startDate <= last) ||
    (employee.endDate !== null && employee.endDate >= first && employee.endDate < last)
  );
}

/** The base salary in effect on `date`: the latest change effective on or before it, or null. */
export function salaryOn(
  changes: readonly { readonly effectiveDate: Date; readonly baseSalarySatang: number }[],
  date: Date,
): number | null {
  let best: { effectiveDate: Date; baseSalarySatang: number } | null = null;
  for (const change of changes) {
    if (change.effectiveDate <= date && (!best || change.effectiveDate > best.effectiveDate)) best = change;
  }
  return best?.baseSalarySatang ?? null;
}

export type EmployeeMonth = {
  readonly employeeId: string;
  readonly code: string;
  readonly baseSalary: number;
  /** Unpaid leave in this month, in half-days. */
  readonly unpaidHalves: number;
  readonly ssoEnrolled: boolean;
  readonly ytd: YearToDate;
};

export type PayslipResult = MonthResult & Omit<EmployeeMonth, "baseSalary" | "ssoEnrolled">;

/**
 * Runs the engine for every employee of the month. Throws NEGATIVE_NET naming every employee whose net
 * would be below zero (the DB refuses it too); with the 1,650 salary floor this does not happen (SPEC §3.3).
 */
export function calculatePayslips(config: PayrollConfig, month: number, employees: readonly EmployeeMonth[]): PayslipResult[] {
  const results = employees.map((employee) => ({
    ...calculateMonth(config, {
      month,
      baseSalary: employee.baseSalary,
      unpaidDays: employee.unpaidHalves / 2,
      ssoEnrolled: employee.ssoEnrolled,
      ytd: employee.ytd,
    }),
    employeeId: employee.employeeId,
    code: employee.code,
    unpaidHalves: employee.unpaidHalves,
    ytd: employee.ytd,
  }));
  const negative = results.filter((result) => result.net < 0).map((result) => result.code);
  if (negative.length > 0) {
    throw new PayrollRuleError(
      "NEGATIVE_NET",
      `เงินได้สุทธิติดลบ คำนวณรอบนี้ไม่ได้: ${negative.join(", ")} ตรวจเงินเดือนฐาน (ขั้นต่ำ ${formatBaht(config.sso.minWage)}) และวันลาไม่รับค่าจ้าง`,
    );
  }
  return results;
}
