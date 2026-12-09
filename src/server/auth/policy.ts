import type { Actor } from "./actor";
import { ForbiddenError } from "./errors";

/**
 * Who may do what (docs/TEST_PLAN.md section 4). Pure: services load the facts and pass them in.
 * Server Actions still call requireRole()/requireSelfOrRole() first; these add the
 * relationship rules (own team, own request, four-eyes) that a role alone cannot express.
 */

/** Submit or cancel a leave request: only for yourself, whatever your role. */
export function canManageOwnLeave(actor: Actor, ownerEmployeeId: string): boolean {
  return actor.employeeId !== null && actor.employeeId === ownerEmployeeId;
}

/**
 * Approve or reject a leave request: HR, or the requester's direct manager.
 * Never the requester (approver ≠ requester), not even HR.
 */
export function canDecideLeave(
  actor: Actor,
  request: { employeeId: string; requesterManagerId: string | null },
): boolean {
  if (actor.employeeId !== null && actor.employeeId === request.employeeId) return false;
  if (actor.role === "HR") return true;
  return (
    actor.role === "MANAGER" &&
    actor.employeeId !== null &&
    request.requesterManagerId === actor.employeeId
  );
}

/**
 * See a leave request in full, including its attachment: the requester, their direct manager, or HR.
 */
export function canViewLeave(
  actor: Actor,
  request: { employeeId: string; requesterManagerId: string | null },
): boolean {
  if (actor.employeeId !== null && actor.employeeId === request.employeeId) return true;
  if (actor.role === "HR") return true;
  return actor.role === "MANAGER" && actor.employeeId !== null && request.requesterManagerId === actor.employeeId;
}

/**
 * Whose leave the team calendar and the dashboard show (SPEC §3.2): HR everyone, a manager themself and
 * their direct reports, an employee their own department.
 */
export type CalendarScope = { kind: "all" } | { kind: "team"; employeeId: string } | { kind: "department"; employeeId: string } | { kind: "none" };

export function calendarScope(actor: Actor): CalendarScope {
  if (actor.role === "HR") return { kind: "all" };
  if (actor.employeeId === null) return { kind: "none" };
  return { kind: actor.role === "MANAGER" ? "team" : "department", employeeId: actor.employeeId };
}

/** Leave types on the calendar are for HR and managers, and everyone sees their own; otherwise just "ลา". */
export function canSeeLeaveTypeOnCalendar(actor: Actor, ownerEmployeeId: string): boolean {
  return actor.role === "HR" || actor.role === "MANAGER" || canManageOwnLeave(actor, ownerEmployeeId);
}

export function canViewAuditLog(actor: Actor): boolean {
  return actor.role === "HR";
}

/** A payslip: its owner, or HR. */
export function canViewPayslip(actor: Actor, payslipEmployeeId: string): boolean {
  return actor.role === "HR" || (actor.employeeId !== null && actor.employeeId === payslipEmployeeId);
}

/** Create, edit or end employees. */
export function canManageEmployees(actor: Actor): boolean {
  return actor.role === "HR";
}

/** Leave types and holidays (/hr/settings). */
export function canManageSettings(actor: Actor): boolean {
  return actor.role === "HR";
}

/** Calculate (or recalculate) and lock a payroll run. */
export function canCalculatePayroll(actor: Actor): boolean {
  return actor.role === "HR";
}

export function canLockPayroll(actor: Actor): boolean {
  return actor.role === "HR";
}

/** Approve a calculated run: HR, and not the person who calculated it (four-eyes). */
export function canApprovePayroll(actor: Actor, run: { calculatedById: string | null }): boolean {
  return actor.role === "HR" && run.calculatedById !== null && run.calculatedById !== actor.userId;
}

/** Throws ForbiddenError unless `allowed`. Keeps call sites one line long. */
export function assertAllowed(allowed: boolean, message?: string): asserts allowed {
  if (!allowed) throw new ForbiddenError(message);
}
