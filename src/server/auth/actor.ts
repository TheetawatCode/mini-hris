import type { PrismaClient } from "@/server/db/generated/client";
import type { Role } from "@/server/db/generated/enums";
import { bangkokToday } from "@/server/time";

/** The signed-in user as every guard, policy and service sees it. Always read fresh from the DB. */
export type Actor = {
  userId: string;
  name: string;
  email: string;
  role: Role;
  employeeId: string | null;
};

type Db = Pick<PrismaClient, "user">;

/**
 * Loads the user behind a session. Returns null when the user is gone or their employee record
 * ended before today (Asia/Bangkok): a former employee keeps no access even with a live JWT.
 */
export async function loadActor(db: Db, userId: string, now: Date): Promise<Actor | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      employeeId: true,
      employee: { select: { endDate: true } },
    },
  });
  if (!user) return null;
  if (user.employee?.endDate && user.employee.endDate < bangkokToday(now)) return null;
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    employeeId: user.employeeId,
  };
}
