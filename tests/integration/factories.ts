import type { Role } from "@/server/db/generated/enums";
import type { Actor } from "@/server/auth/actor";
import { db } from "./db";

/**
 * Small builders for integration tests (docs/TEST_PLAN.md section 7), so tests never depend on seed data.
 * All data is fictional.
 */

let counter = 0;
const next = () => ++counter;

export const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

export async function makeDepartment(name = `แผนกทดสอบ ${next()}`) {
  return db.department.create({ data: { name } });
}

type EmployeeOptions = {
  role?: Role;
  managerId?: string | null;
  departmentId?: string;
  startDate?: string;
  endDate?: string | null;
  ssoEnrolled?: boolean;
  passwordHash?: string;
};

/** An employee plus their login. Returns both, and the Actor the guards would build. */
export async function makeEmployee(options: EmployeeOptions = {}) {
  const n = next();
  const departmentId = options.departmentId ?? (await makeDepartment()).id;
  const email = `test.user${n}@example.com`;
  const employee = await db.employee.create({
    data: {
      code: `T${String(n).padStart(4, "0")}`,
      firstNameTh: `ทดสอบ${n}`,
      lastNameTh: "สมมติ",
      email,
      departmentId,
      position: "ตำแหน่งทดสอบ",
      managerId: options.managerId ?? null,
      startDate: day(options.startDate ?? "2024-01-01"),
      endDate: options.endDate ? day(options.endDate) : null,
      ssoEnrolled: options.ssoEnrolled ?? true,
    },
  });
  const user = await db.user.create({
    data: {
      email,
      name: `${employee.firstNameTh} ${employee.lastNameTh}`,
      role: options.role ?? "EMPLOYEE",
      // Not a valid bcrypt hash unless the test passes one: password login stays impossible.
      passwordHash: options.passwordHash ?? "not-a-hash",
      employeeId: employee.id,
    },
  });
  const actor: Actor = {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    employeeId: employee.id,
  };
  return { employee, user, actor };
}

export async function makeLeaveType(overrides: { code?: string; paid?: boolean; daysPerYear?: number } = {}) {
  return db.leaveType.create({
    data: {
      code: overrides.code ?? `TYPE${next()}`,
      nameTh: "ประเภทลาทดสอบ",
      daysPerYear: overrides.daysPerYear ?? 6,
      paid: overrides.paid ?? true,
    },
  });
}

export async function makeLeave(employeeId: string, overrides: { status?: "PENDING" | "APPROVED" } = {}) {
  const type = await makeLeaveType();
  return db.leaveRequest.create({
    data: {
      employeeId,
      leaveTypeId: type.id,
      startDate: day("2026-12-21"),
      endDate: day("2026-12-22"),
      workingDays: "2",
      reason: "ทดสอบ",
      status: overrides.status ?? "PENDING",
    },
  });
}

export async function makePayrollRun(overrides: { year?: number; month?: number } = {}) {
  return db.payrollRun.create({
    data: { year: overrides.year ?? 2026, month: overrides.month ?? 12 },
  });
}

/** A payslip row with fixed, internally consistent figures (30,000 baht, no leave). */
export async function makePayslip(runId: string, employeeId: string) {
  return db.payslip.create({
    data: {
      runId,
      employeeId,
      baseSalarySatang: 3_000_000,
      unpaidDays: "0",
      unpaidDeductionSatang: 0,
      grossSatang: 3_000_000,
      ssoSatang: 87_500,
      whtSatang: 16_458,
      netSatang: 2_896_042,
      ytdGrossSatang: 0,
      ytdSsoSatang: 0,
      ytdWhtSatang: 0,
    },
  });
}
