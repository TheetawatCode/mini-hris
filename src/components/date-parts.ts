/** Pure helpers behind DatePicker: ISO day ⇄ day / month / Buddhist Era year, as the strings the controls hold. */

export type DateParts = { day: string; month: string; year: string };

const BE_OFFSET = 543;
// Same bounds as a plausible HR date; anything else is a typo (usually a Gregorian year typed in).
const MIN_YEAR = 1900;
const MAX_YEAR = 2200;

export const toBuddhistYear = (gregorian: number) => gregorian + BE_OFFSET;

/** "2026-12-15" → { day: "15", month: "12", year: "2569" }. Anything else gives empty parts. */
export function partsFromIso(iso: string): DateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return { day: "", month: "", year: "" };
  return { day: String(Number(match[3])), month: String(Number(match[2])), year: String(toBuddhistYear(Number(match[1]))) };
}

const gregorianYear = (year: string): number | null => {
  if (!/^\d{4}$/.test(year)) return null;
  const gregorian = Number(year) - BE_OFFSET;
  return gregorian >= MIN_YEAR && gregorian <= MAX_YEAR ? gregorian : null;
};

/** The ISO day for the parts, or "" while they are incomplete or not a real calendar day (31 ก.พ.). */
export function dateFromParts({ day, month, year }: DateParts): string {
  const gregorian = gregorianYear(year);
  if (gregorian === null || !day || !month) return "";
  const iso = `${gregorian}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const date = new Date(`${iso}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : "";
}

/** Days to offer for the chosen month: 31 until the month is known, 29 for February without a valid year. */
export function daysInMonth({ month, year }: Pick<DateParts, "month" | "year">): number {
  const m = Number(month);
  if (!m) return 31;
  const gregorian = gregorianYear(year) ?? 2000; // a leap year, so 29 February stays available
  return new Date(Date.UTC(gregorian, m, 0)).getUTCDate();
}
