import { businessToday } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { auth } from "./auth";
import { createGuards } from "./guards";

/**
 * The guards every Server Action and Route Handler must call first (CLAUDE.md rule 3).
 * Hiding UI is not authorization.
 */
export const { requireUser, requireRole, requireSelfOrRole } = createGuards({
  getSessionUserId: async () => (await auth())?.user?.id ?? null,
  db: getDb,
  today: () => businessToday(),
});

export type { Actor } from "./actor";
export { ForbiddenError, UnauthenticatedError } from "./errors";
