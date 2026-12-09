/**
 * The dashboard (SPEC §3.4): only reads, and only figures other pages already show. Each part comes from
 * the service that owns it, with that service's permission checks.
 */
import { UnknownTaxYearError } from "@/domain/payroll/config";
import { nextPayday } from "@/domain/payroll/payday";
import type { Actor } from "@/server/auth/actor";
import type { PrismaClient } from "@/server/db/generated/client";
import { type CalendarEntry, getCalendarDays } from "./calendar";
import { listApprovalQueue, listMyLeave } from "./leave";
import { listMyPayslips } from "./payroll";

/** Null when the next payday falls in a year without payroll settings (never guessed, SPEC A7). */
async function payday(db: PrismaClient, today: Date): Promise<Date | null> {
  const rows = await db.holiday.findMany({ select: { date: true } });
  try {
    return nextPayday(today, new Set(rows.map((row) => row.date.toISOString().slice(0, 10))));
  } catch (error) {
    if (error instanceof UnknownTaxYearError) return null;
    throw error;
  }
}

export async function getDashboard(db: PrismaClient, actor: Actor, today: Date) {
  const decides = actor.role === "MANAGER" || actor.role === "HR";
  const [approvals, [todayDay], nextPay, mine, payslips] = await Promise.all([
    decides ? listApprovalQueue(db, actor) : Promise.resolve(null),
    getCalendarDays(db, actor, today, today),
    payday(db, today),
    actor.employeeId ? listMyLeave(db, actor, today) : Promise.resolve(null),
    listMyPayslips(db, actor),
  ]);
  const onLeave: CalendarEntry[] = todayDay!.entries.filter((entry) => entry.status === "APPROVED");
  return {
    approvals,
    onLeave,
    /** People, not requests: two half days are one person. */
    onLeaveCount: new Set(onLeave.map((entry) => entry.employeeId)).size,
    nextPayday: nextPay,
    vacation: mine?.balances.find((row) => row.code === "VACATION") ?? null,
    /** Null: this account has no employee record. */
    myLeave: mine?.requests.slice(0, 5) ?? null,
    latestPayslip: payslips[0] ?? null,
  };
}
