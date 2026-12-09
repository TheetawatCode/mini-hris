// `@db.Date` values are UTC midnight of a Bangkok calendar day, so format them in UTC.
const shortDate = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const longDate = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
  year: "numeric",
});

export const formatDate = (date: Date) => shortDate.format(date);

/** For the hint under a date input: "2026-12-07" → "7 ธันวาคม 2569". Empty for an incomplete value. */
export function formatIsoDateLong(iso: string): string {
  const date = new Date(`${iso}T00:00:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(date.getTime()) ? longDate.format(date) : "";
}

/** "2.0" → "2", "2.5" → "2.5". */
export const formatDaysNumber = (days: string): string => days.replace(/\.0$/, "");

/** "2.5" → "2.5 วัน", "2.0" → "2 วัน" (Design System: leave as `8.5 วัน`). Plain text; in JSX use <LeaveDays>. */
export function formatLeaveDays(days: string): string {
  return `${formatDaysNumber(days)} วัน`;
}

const HALF_TH = { MORNING: "ครึ่งเช้า", AFTERNOON: "ครึ่งบ่าย" } as const;
type Half = keyof typeof HALF_TH | null;

/** "21 ธ.ค. 2569 (ครึ่งบ่าย) – 22 ธ.ค. 2569", or one day "15 ธ.ค. 2569 (ครึ่งเช้า)". */
export function formatLeaveRange(start: Date, end: Date, startHalf: Half, endHalf: Half): string {
  const withHalf = (date: Date, half: Half) => `${formatDate(date)}${half ? ` (${HALF_TH[half]})` : ""}`;
  if (start.getTime() === end.getTime()) return withHalf(start, startHalf);
  return `${withHalf(start, startHalf)} – ${withHalf(end, endHalf)}`;
}

const monthYear = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "UTC", month: "long", year: "numeric" });

/** A payroll month: (2026, 11) → "พฤศจิกายน 2569". */
export function formatPeriod(year: number, month: number): string {
  return monthYear.format(new Date(Date.UTC(year, month - 1, 1)));
}
