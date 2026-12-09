import type { Prisma } from "@/server/db/generated/client";

/**
 * Transaction-scoped advisory lock between holiday writes (exclusive) and leave writes (shared): a leave
 * saved while a holiday is added either sees the new holiday, or is seen by the holiday's overlap check.
 */
const HOLIDAYS_LOCK = 6_200_001;

export async function lockHolidaysExclusive(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${HOLIDAYS_LOCK}::bigint)`;
}

export async function lockHolidaysShared(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(${HOLIDAYS_LOCK}::bigint)`;
}
