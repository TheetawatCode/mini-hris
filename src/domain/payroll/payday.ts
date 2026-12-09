/**
 * Payday (SPEC §3.4). Pure: "today" and holidays are passed in. Shown on the dashboard only;
 * no payroll figure depends on it.
 */
import { leaveSlots } from "../leave/days";
import { getPayrollConfig } from "./config";
import { type YearMonth, firstDayOf, lastDayOf, taxYearOf } from "./run";

/** The payday of a month under that tax year's `payday` setting. Throws when the year has no config. */
export function paydayOf(ym: YearMonth, holidays: ReadonlySet<string>): Date {
  // "LAST_WORKING_DAY" is the only setting; reading the config also refuses unknown years.
  getPayrollConfig(taxYearOf(ym.year));
  const month = { start: firstDayOf(ym), end: lastDayOf(ym), startHalf: null, endHalf: null };
  // Working days as leave counts them: no weekends, no holidays.
  return new Date(`${leaveSlots(month, holidays).at(-1)!.day}T00:00:00.000Z`);
}

/** The first payday on or after `today`. */
export function nextPayday(today: Date, holidays: ReadonlySet<string>): Date {
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth() + 1;
  const thisMonth = paydayOf({ year, month }, holidays);
  if (thisMonth >= today) return thisMonth;
  return paydayOf(month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 }, holidays);
}
