import { bangkokToday } from "./time";

/**
 * The one server-side clock for business "today" (SPEC A7). Everything that asks "what day is it"
 * for a business rule (leave cancellation, active employees, eligibility) comes through here.
 *
 * Real time is still used for AuditLog.at, session age and createdAt/updatedAt.
 * This file is the only place in src/server allowed to read the wall clock for business days
 * (eslint.config.mjs).
 */

type Env = Record<string, string | undefined>;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2026-12-15" → Date at UTC midnight, or null if it is not a real calendar day. */
export function parseIsoDay(value: string): Date | null {
  if (!ISO_DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? date : null;
}

/**
 * The simulated day when DEMO_MODE=true, otherwise null.
 * A missing or malformed DEMO_TODAY in demo mode is a configuration error, not a reason to fall back
 * to the real date silently.
 */
export function demoToday(env: Env = process.env): Date | null {
  if (env.DEMO_MODE !== "true") return null;
  const raw = env.DEMO_TODAY?.trim() ?? "";
  const parsed = parseIsoDay(raw);
  if (!parsed) {
    throw new Error(`DEMO_MODE=true needs DEMO_TODAY as an ISO date (e.g. 2026-12-15); got "${raw}".`);
  }
  return parsed;
}

/**
 * Business today: the Asia/Bangkok calendar day as a Date at UTC midnight, which is how
 * Prisma returns `@db.Date` columns. `now` is injectable for tests only.
 */
export function businessToday(env: Env = process.env, now: () => Date = () => new Date()): Date {
  return demoToday(env) ?? bangkokToday(now());
}
