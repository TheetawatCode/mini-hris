import type { PrismaClient } from "@/server/db/generated/client";
import type { Role } from "@/server/db/generated/enums";
import { type Actor, loadActor } from "./actor";
import { ForbiddenError, UnauthenticatedError } from "./errors";

type Db = Pick<PrismaClient, "user">;

export type GuardDeps = {
  /** The user id in the current session, or null. */
  getSessionUserId: () => Promise<string | null>;
  /** Lazy, so importing the guards never needs a database (e.g. during build). */
  db: () => Db;
  /** Business today (src/server/clock.ts). */
  today: () => Date;
};

/**
 * Builds the guards over a session source. The app binds them to Auth.js in `./index.ts`;
 * tests bind them to a fake session and the test database.
 */
export function createGuards(deps: GuardDeps) {
  /** The signed-in, still-active user. Role comes from the DB, not the JWT. */
  async function requireUser(): Promise<Actor> {
    const userId = await deps.getSessionUserId();
    if (!userId) throw new UnauthenticatedError();
    const actor = await loadActor(deps.db(), userId, deps.today());
    if (!actor) throw new UnauthenticatedError();
    return actor;
  }

  /** The signed-in user, who must hold one of `roles`. */
  async function requireRole(...roles: [Role, ...Role[]]): Promise<Actor> {
    const actor = await requireUser();
    if (!roles.includes(actor.role)) throw new ForbiddenError();
    return actor;
  }

  /** The signed-in user, who must be `employeeId` themself or hold one of `roles`. */
  async function requireSelfOrRole(employeeId: string, ...roles: Role[]): Promise<Actor> {
    const actor = await requireUser();
    const isSelf = actor.employeeId !== null && actor.employeeId === employeeId;
    if (!isSelf && !roles.includes(actor.role)) throw new ForbiddenError();
    return actor;
  }

  return { requireUser, requireRole, requireSelfOrRole };
}
