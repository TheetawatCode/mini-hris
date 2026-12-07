/** Page-level versions of the guards: redirect to /login, or answer 403, instead of throwing. */
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import type { Role } from "@/server/db/generated/enums";
import { type Actor, ForbiddenError, requireRole, requireUser, UnauthenticatedError } from ".";

function toNavigation(error: unknown): never {
  if (error instanceof UnauthenticatedError) redirect("/login");
  if (error instanceof ForbiddenError) forbidden();
  throw error;
}

/** Cached per request: the layout and the page share one database read. */
export const requirePageUser = cache((): Promise<Actor> => requireUser().catch(toNavigation));

export function requirePageRole(...roles: [Role, ...Role[]]): Promise<Actor> {
  return requireRole(...roles).catch(toNavigation);
}
