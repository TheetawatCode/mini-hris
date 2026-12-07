import type { Role } from "@/server/db/generated/enums";

/**
 * Seed accounts behind the three demo buttons. The employee reports to the manager,
 * so the demo leave → approval flow works end to end. A second HR account exists for four-eyes.
 */
export const DEMO_ACCOUNTS = {
  EMPLOYEE: "pimchanok.w@example.com",
  MANAGER: "thanaphon.r@example.com",
  HR: "sunisa.p@example.com",
} as const satisfies Record<Role, string>;

/** The three accounts behind the demo buttons must keep working for the next visitor. */
export function isProtectedDemoAccount(
  email: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return isDemoMode(env) && Object.values<string>(DEMO_ACCOUNTS).includes(email);
}

/** Demo login works only when DEMO_MODE is exactly "true". Read at call time, never cached. */
export function isDemoMode(env: Record<string, string | undefined> = process.env): boolean {
  return env.DEMO_MODE === "true";
}
