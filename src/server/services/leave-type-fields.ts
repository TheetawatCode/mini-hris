import type { Prisma } from "@/server/db/generated/client";

/**
 * The LeaveType columns read by queries that decide whether a type is open for requests. `active` is
 * named explicitly, so a Prisma client generated before that column existed (a dev server across
 * `prisma generate`, PR #14) fails with a validation error instead of returning rows without it, which
 * would read as `undefined` → inactive and silently close every leave type.
 */
export const LEAVE_TYPE_FIELDS = {
  id: true,
  code: true,
  nameTh: true,
  daysPerYear: true,
  paid: true,
  requiresAttachmentAfterDays: true,
  minServiceMonths: true,
  active: true,
} as const satisfies Prisma.LeaveTypeSelect;
