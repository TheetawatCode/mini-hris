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
