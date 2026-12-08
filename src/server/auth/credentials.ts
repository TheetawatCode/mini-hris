import { compare, hash } from "bcryptjs";
import { z } from "zod";
import type { PrismaClient } from "@/server/db/generated/client";
import { type Actor, loadActor } from "./actor";
import { DEMO_ACCOUNTS, isDemoMode } from "./demo";
import { DemoAccountInactiveError, DemoAccountNotFoundError } from "./demo-errors";

type Db = Pick<PrismaClient, "user">;

export const BCRYPT_COST = 12;

export function hashPassword(password: string): Promise<string> {
  return hash(password, BCRYPT_COST);
}

// Hash of a random throwaway string. Compared against when the email is unknown,
// so a miss costs the same time as a wrong password (no account enumeration by timing).
const DUMMY_HASH = "$2b$12$76TpOub.zfsIU.ULMmBtzu33iX5e.2afApvGgC//./O1fR7aKtHF6";

export const passwordCredentials = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});

export const demoCredentials = z.object({
  role: z.enum(["EMPLOYEE", "MANAGER", "HR"]),
});

/** Email + password sign-in. Returns null on any failure; never says which part was wrong. */
export async function authorizePassword(db: Db, input: unknown, today: Date): Promise<Actor | null> {
  const parsed = passwordCredentials.safeParse(input);
  if (!parsed.success) return null;

  const user = await db.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true, passwordHash: true },
  });
  const ok = await compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user?.passwordHash || !ok) return null;
  return loadActor(db, user.id, today);
}

/** One-click demo sign-in as a seed account. Refuses (null) unless DEMO_MODE=true; throws when the account is missing or inactive. */
export async function authorizeDemo(
  db: Db,
  input: unknown,
  today: Date,
  env: Record<string, string | undefined> = process.env,
): Promise<Actor | null> {
  if (!isDemoMode(env)) return null;
  const parsed = demoCredentials.safeParse(input);
  if (!parsed.success) return null;

  const email = DEMO_ACCOUNTS[parsed.data.role];
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) throw new DemoAccountNotFoundError(email);
  const actor = await loadActor(db, user.id, today);
  if (!actor) throw new DemoAccountInactiveError(email);
  return actor;
}
