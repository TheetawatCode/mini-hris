const bangkokDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Bangkok",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * The Asia/Bangkok calendar day of `now`, as a Date at UTC midnight.
 * That is how Prisma returns `@db.Date` columns, so the two compare directly.
 */
export function bangkokToday(now: Date): Date {
  return new Date(`${bangkokDay.format(now)}T00:00:00.000Z`);
}
