/**
 * Audit log reads (SPEC §3.5), HR only. Rows are written by the services that make each change; nothing
 * here writes. `at` is real time (SPEC A7), filtered by Asia/Bangkok calendar day.
 */
import type { Actor } from "@/server/auth/actor";
import { assertAllowed, canViewAuditLog } from "@/server/auth/policy";
import type { Prisma, PrismaClient } from "@/server/db/generated/client";

export const AUDIT_PAGE_SIZE = 20;

export type AuditFilters = {
  action?: string;
  actorId?: string;
  /** Bangkok calendar days ("2026-12-15" at UTC midnight), both inclusive. */
  from?: Date;
  to?: Date;
  page?: number;
};

/** Names behind the ids found in before/after, so the page can show words. */
export type AuditNames = {
  departments: Record<string, string>;
  employees: Record<string, string>;
  leaveTypes: Record<string, string>;
  users: Record<string, string>;
};

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The instant a Bangkok calendar day starts. */
const startOfDay = (day: Date) => new Date(day.getTime() - BANGKOK_OFFSET_MS);

const fullName = (row: { firstNameTh: string; lastNameTh: string }) => `${row.firstNameTh} ${row.lastNameTh}`;
const byId = <T extends { id: string }>(rows: T[], name: (row: T) => string) =>
  Object.fromEntries(rows.map((row) => [row.id, name(row)]));

export async function listAuditLog(db: PrismaClient, actor: Actor, filters: AuditFilters) {
  assertAllowed(canViewAuditLog(actor));
  const where: Prisma.AuditLogWhereInput = {
    ...(filters.action ? { action: filters.action } : {}),
    ...(filters.actorId ? { actorId: filters.actorId } : {}),
    at: {
      ...(filters.from ? { gte: startOfDay(filters.from) } : {}),
      ...(filters.to ? { lt: new Date(startOfDay(filters.to).getTime() + DAY_MS) } : {}),
    },
  };

  const total = await db.auditLog.count({ where });
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.trunc(filters.page ?? 1) || 1), pages);

  const [rows, actions, actors, departments, employees, leaveTypes, users] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: [{ at: "desc" }, { id: "desc" }],
      skip: (page - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
      include: { actor: { select: { name: true } } },
    }),
    db.auditLog.findMany({ distinct: ["action"], select: { action: true } }),
    db.user.findMany({ where: { auditLogs: { some: {} } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.department.findMany({ select: { id: true, name: true } }),
    db.employee.findMany({ select: { id: true, firstNameTh: true, lastNameTh: true } }),
    db.leaveType.findMany({ select: { id: true, nameTh: true } }),
    db.user.findMany({ select: { id: true, name: true } }),
  ]);

  const idsOf = (entity: string) => rows.filter((row) => row.entity === entity).map((row) => row.entityId);
  const [leaves, runs] = await Promise.all([
    db.leaveRequest.findMany({
      where: { id: { in: idsOf("LeaveRequest") } },
      select: { id: true, employeeId: true, startDate: true, endDate: true },
    }),
    db.payrollRun.findMany({ where: { id: { in: idsOf("PayrollRun") } }, select: { id: true, year: true, month: true } }),
  ]);
  const names: AuditNames = {
    departments: byId(departments, (row) => row.name),
    employees: byId(employees, fullName),
    leaveTypes: byId(leaveTypes, (row) => row.nameTh),
    users: byId(users, (row) => row.name),
  };
  const leaveById = new Map(leaves.map((row) => [row.id, row]));
  const runById = new Map(runs.map((row) => [row.id, row]));

  /** What the row is about. A deleted draft or an unknown entity has no subject. */
  const subjectOf = (entity: string, id: string, before: unknown, after: unknown) => {
    // A deleted leave type or holiday is named from what the row recorded.
    const recorded = (after ?? before) as { nameTh?: unknown; date?: unknown } | null;
    if (entity === "LeaveType") {
      const name = names.leaveTypes[id] ?? (typeof recorded?.nameTh === "string" ? recorded.nameTh : null);
      return { kind: "label" as const, text: name };
    }
    if (entity === "Holiday" && typeof recorded?.nameTh === "string" && typeof recorded.date === "string") {
      return { kind: "holiday" as const, name: recorded.nameTh, date: new Date(`${recorded.date}T00:00:00.000Z`) };
    }
    if (entity === "Employee") return { kind: "person" as const, name: names.employees[id] ?? null };
    if (entity === "User") return { kind: "person" as const, name: names.users[id] ?? null };
    const run = entity === "PayrollRun" ? runById.get(id) : undefined;
    if (run) return { kind: "run" as const, year: run.year, month: run.month };
    const leave = entity === "LeaveRequest" ? leaveById.get(id) : undefined;
    if (leave) {
      return { kind: "leave" as const, name: names.employees[leave.employeeId] ?? null, start: leave.startDate, end: leave.endDate };
    }
    return null;
  };

  return {
    entries: rows.map((row) => ({
      id: row.id,
      at: row.at,
      action: row.action,
      actorName: row.actor.name,
      subject: subjectOf(row.entity, row.entityId, row.before, row.after),
      before: row.before,
      after: row.after,
    })),
    total,
    page,
    pages,
    actions: actions.map((row) => row.action).toSorted(),
    actors,
    names,
  };
}
