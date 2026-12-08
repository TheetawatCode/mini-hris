/**
 * Employee use cases (SPEC §3.1). Every function checks the policy; every write also records an
 * AuditLog row in the same transaction. `today` is the Bangkok calendar day, passed in by the caller.
 * Employees are never deleted, and SalaryChange rows are only ever added.
 * `env` is only read for DEMO_MODE, which protects the three demo accounts.
 */
import { formatBaht } from "@/domain/money";
import { minBaseSalary } from "@/domain/payroll/config";
import { taxYearOf } from "@/domain/payroll/run";
import type { Actor } from "@/server/auth/actor";
import { isProtectedDemoAccount } from "@/server/auth/demo";
import { assertAllowed, canManageEmployees } from "@/server/auth/policy";
import { Prisma, type PrismaClient } from "@/server/db/generated/client";
import {
  employeeProfileSchema,
  endEmploymentSchema,
  newEmployeeSchema,
  parseInput,
  salaryChangeSchema,
} from "./employee-schema";
import { NotFoundError, ValidationError } from "./errors";

type Tx = Prisma.TransactionClient;
type Env = Record<string, string | undefined>;

export const SALARY_MONTH_LOCKED = "เดือนนี้ปิดรอบเงินเดือนแล้ว เลือกวันที่มีผลหลังรอบล่าสุด";
export const DEMO_ACCOUNT_PROTECTED =
  "บัญชีสาธิต: ขณะเปิดโหมดสาธิต เปลี่ยนอีเมล บทบาท หรือบันทึกการพ้นสภาพไม่ได้";

export type EmployeeStatus = "ACTIVE" | "ENDED";
export type EmployeeFilters = { q?: string; departmentId?: string; status?: EmployeeStatus };

const iso = (date: Date) => date.toISOString().slice(0, 10);

/** Still employed on `today`: the last working day counts (same rule as sign-in, see auth/actor.ts). */
const activeOn = (today: Date): Prisma.EmployeeWhereInput => ({
  OR: [{ endDate: null }, { endDate: { gte: today } }],
});

export function employeeStatus(endDate: Date | null, today: Date): EmployeeStatus {
  return endDate && endDate < today ? "ENDED" : "ACTIVE";
}

export async function listEmployees(db: PrismaClient, actor: Actor, filters: EmployeeFilters, today: Date) {
  assertAllowed(canManageEmployees(actor));

  const words = (filters.q ?? "").trim().split(/\s+/).filter(Boolean);
  const and: Prisma.EmployeeWhereInput[] = words.map((word) => {
    const contains = { contains: word, mode: "insensitive" as const };
    return {
      OR: [
        { code: contains },
        { firstNameTh: contains },
        { lastNameTh: contains },
        { email: contains },
        { position: contains },
      ],
    };
  });
  if (filters.departmentId) and.push({ departmentId: filters.departmentId });
  if (filters.status === "ACTIVE") and.push(activeOn(today));
  if (filters.status === "ENDED") and.push({ endDate: { lt: today } });

  const rows = await db.employee.findMany({
    where: { AND: and },
    orderBy: { code: "asc" },
    select: {
      id: true,
      code: true,
      firstNameTh: true,
      lastNameTh: true,
      email: true,
      position: true,
      endDate: true,
      department: { select: { name: true } },
      user: { select: { passwordHash: true } },
    },
  });
  // The hash never leaves the service; callers only learn whether there is one.
  return rows.map(({ user, ...row }) => ({
    ...row,
    status: employeeStatus(row.endDate, today),
    accountActive: Boolean(user?.passwordHash),
  }));
}

/** Choices for the filters and the form. `excludeId` keeps a person out of their own manager list. */
export async function getEmployeeFormOptions(db: PrismaClient, actor: Actor, today: Date, excludeId?: string) {
  assertAllowed(canManageEmployees(actor));
  const [departments, managers] = await Promise.all([
    db.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.employee.findMany({
      where: { AND: [activeOn(today), excludeId ? { id: { not: excludeId } } : {}] },
      orderBy: { code: "asc" },
      select: { id: true, code: true, firstNameTh: true, lastNameTh: true },
    }),
  ]);
  return { departments, managers };
}

export async function getEmployee(
  db: PrismaClient,
  actor: Actor,
  id: string,
  today: Date,
  env: Env = process.env,
) {
  assertAllowed(canManageEmployees(actor));
  const employee = await db.employee.findUnique({
    where: { id },
    include: {
      manager: { select: { id: true, code: true, firstNameTh: true, lastNameTh: true } },
      salaryChanges: { orderBy: { effectiveDate: "desc" } },
      user: { select: { role: true, email: true, passwordHash: true } },
      _count: { select: { reports: { where: activeOn(today) } } },
    },
  });
  if (!employee) throw new NotFoundError("ไม่พบพนักงาน");
  const current = employee.salaryChanges.find((change) => change.effectiveDate <= today);
  const { user, ...rest } = employee;
  return {
    ...rest,
    role: user?.role ?? null,
    accountActive: Boolean(user?.passwordHash),
    isDemoAccount: user !== null && isProtectedDemoAccount(user.email, env),
    status: employeeStatus(employee.endDate, today),
    currentSalaryChangeId: current?.id ?? null,
    isSelf: actor.employeeId === employee.id,
  };
}

/** The Employee columns of the form. `role` belongs to the User and is handled apart. */
type Profile = Omit<ReturnType<typeof employeeProfileSchema.parse>, "role">;

const snapshot = (profile: Profile) => ({ ...profile, startDate: iso(profile.startDate) });

function audit(
  tx: Tx,
  actor: Actor,
  action: string,
  employeeId: string,
  before: Prisma.InputJsonValue | null,
  after: Prisma.InputJsonValue,
) {
  return tx.auditLog.create({
    data: {
      actorId: actor.userId,
      action,
      entity: "Employee",
      entityId: employeeId,
      before: before ?? Prisma.DbNull,
      after,
    },
  });
}

/** Rules that need the database. `id` is null for a new employee. */
async function checkReferences(tx: Tx, id: string | null, profile: Profile, today: Date) {
  const errors: Record<string, string> = {};
  const others = id ? { id: { not: id } } : {};

  if (await tx.employee.findFirst({ where: { code: profile.code, ...others }, select: { id: true } })) {
    errors.code = "รหัสพนักงานนี้ถูกใช้แล้ว";
  }
  const emailTaken =
    (await tx.employee.findFirst({ where: { email: profile.email, ...others }, select: { id: true } })) ??
    (await tx.user.findFirst({
      where: { email: profile.email, ...(id ? { NOT: { employeeId: id } } : {}) },
      select: { id: true },
    }));
  if (emailTaken) errors.email = "อีเมลนี้ถูกใช้แล้ว";

  if (!(await tx.department.findUnique({ where: { id: profile.departmentId }, select: { id: true } }))) {
    errors.departmentId = "ไม่พบแผนกที่เลือก";
  }

  if (profile.managerId) {
    const manager = await tx.employee.findFirst({
      where: { id: profile.managerId, ...activeOn(today) },
      select: { id: true },
    });
    if (!manager) errors.managerId = "หัวหน้าต้องเป็นพนักงานที่ยังทำงานอยู่";
    else if (id && (await reportsTo(tx, profile.managerId, id))) {
      errors.managerId = "เลือกตัวเองหรือคนในสายงานใต้ตัวเองเป็นหัวหน้าไม่ได้";
    }
  }

  if (Object.keys(errors).length) throw new ValidationError(errors);
}

/**
 * Payroll is closed up to the end of the latest APPROVED or LOCKED month: no salary or start date may
 * fall on or before it, including earlier months that never had a run. APPROVED counts so that the
 * payslips locked later match what was approved (SPEC §3.3).
 */
async function assertPayrollOpen(tx: Tx, date: Date, field: string) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  // Runs for this month or later. FOR SHARE: a lock being committed right now is waited for, not missed.
  const runs = await tx.$queryRaw<{ status: string }[]>`
    SELECT "status"::text AS "status" FROM "PayrollRun"
    WHERE ("year", "month") >= (${year}::int, ${month}::int)
    FOR SHARE`;
  if (runs.some((run) => run.status === "APPROVED" || run.status === "LOCKED")) throw new ValidationError({ [field]: SALARY_MONTH_LOCKED });
}

/** The SSO minimum wage of the salary's tax year (SPEC §3.1): keeps every payslip's net ≥ 0. */
function assertSalaryFloor(baseSalary: number, effectiveDate: Date) {
  const floor = minBaseSalary(taxYearOf(effectiveDate.getUTCFullYear()));
  if (baseSalary < floor) throw new ValidationError({ baseSalary: `เงินเดือนฐานต้องไม่ต่ำกว่า ${formatBaht(floor)}` });
}

/** True when `employeeId` is `bossId` or sits anywhere below them. */
async function reportsTo(tx: Tx, employeeId: string, bossId: string): Promise<boolean> {
  const seen = new Set<string>();
  let current: string | null = employeeId;
  while (current && !seen.has(current)) {
    if (current === bossId) return true;
    seen.add(current);
    const row: { managerId: string | null } | null = await tx.employee.findUnique({
      where: { id: current },
      select: { managerId: true },
    });
    current = row?.managerId ?? null;
  }
  return false;
}

/** Two people saving the same code or email at once: the unique index decides, we explain it. */
async function explainDuplicates<T>(work: Promise<T>, errors: Record<string, string>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ValidationError(errors);
    }
    throw error;
  }
}

const DUPLICATE_PROFILE = { form: "รหัสพนักงานหรืออีเมลนี้ถูกใช้แล้ว" };

/**
 * Creates the employee, their account (no password yet, so it cannot sign in) and their first salary,
 * effective on the start date.
 */
export async function createEmployee(db: PrismaClient, actor: Actor, input: unknown, today: Date) {
  assertAllowed(canManageEmployees(actor));
  const { baseSalary, role, ...profile } = parseInput(newEmployeeSchema, input);
  assertSalaryFloor(baseSalary, profile.startDate);

  return explainDuplicates(
    db.$transaction(async (tx) => {
      await checkReferences(tx, null, profile, today);
      await assertPayrollOpen(tx, profile.startDate, "startDate");
      const employee = await tx.employee.create({
        data: {
          ...profile,
          salaryChanges: { create: { effectiveDate: profile.startDate, baseSalarySatang: baseSalary } },
          user: { create: { email: profile.email, name: `${profile.firstNameTh} ${profile.lastNameTh}`, role } },
        },
        select: { id: true },
      });
      await audit(tx, actor, "employee.create", employee.id, null, {
        ...snapshot(profile),
        role,
        baseSalarySatang: baseSalary,
      });
      return employee;
    }),
    DUPLICATE_PROFILE,
  );
}

/** Edits the profile only. Salary goes through addSalaryChange, leaving through endEmployment. */
export async function updateEmployee(
  db: PrismaClient,
  actor: Actor,
  id: string,
  input: unknown,
  today: Date,
  env: Env = process.env,
) {
  assertAllowed(canManageEmployees(actor));
  const { role, ...profile } = parseInput(employeeProfileSchema, input);

  await explainDuplicates(
    db.$transaction(async (tx) => {
      const existing = await tx.employee.findUnique({
        where: { id },
        include: {
          salaryChanges: { orderBy: { effectiveDate: "asc" }, take: 1 },
          user: { select: { id: true, email: true, role: true } },
        },
      });
      if (!existing) throw new NotFoundError("ไม่พบพนักงาน");

      // Only a new value is checked, so older records stay editable.
      if (iso(profile.startDate) !== iso(existing.startDate)) {
        await assertPayrollOpen(tx, profile.startDate, "startDate");
      }

      const { user } = existing;
      const roleChanged = user !== null && user.role !== role;
      if (user && isProtectedDemoAccount(user.email, env)) {
        const refused: Record<string, string> = {};
        if (profile.email !== user.email) refused.email = DEMO_ACCOUNT_PROTECTED;
        if (roleChanged) refused.role = DEMO_ACCOUNT_PROTECTED;
        if (Object.keys(refused).length) throw new ValidationError(refused);
      }
      // Demoting yourself would lock you out, possibly leaving no HR at all.
      if (roleChanged && actor.employeeId === id) {
        throw new ValidationError({ role: "เปลี่ยนบทบาทของตัวเองไม่ได้" });
      }

      // An unchanged manager who has since left must not block other edits.
      const managerUnchanged = profile.managerId === existing.managerId;
      await checkReferences(tx, id, managerUnchanged ? { ...profile, managerId: null } : profile, today);

      const firstSalary = existing.salaryChanges[0];
      if (firstSalary && profile.startDate > firstSalary.effectiveDate) {
        throw new ValidationError({ startDate: "วันเริ่มงานต้องไม่หลังวันที่มีผลของเงินเดือนแรก" });
      }
      if (existing.endDate && profile.startDate > existing.endDate) {
        throw new ValidationError({ startDate: "วันเริ่มงานต้องไม่หลังวันสุดท้ายของการทำงาน" });
      }

      await tx.employee.update({ where: { id }, data: profile });
      // The account mirrors the employee's name and email. Older records may not have one yet.
      const account = { name: `${profile.firstNameTh} ${profile.lastNameTh}`, email: profile.email, role };
      const saved = await tx.user.upsert({
        where: { employeeId: id },
        update: account,
        create: { ...account, employeeId: id },
        select: { id: true },
      });
      if (!user || roleChanged) {
        await tx.auditLog.create({
          data: {
            actorId: actor.userId,
            action: "user.role_change",
            entity: "User",
            entityId: saved.id,
            before: user ? { role: user.role } : Prisma.DbNull,
            after: { role },
          },
        });
      }

      const previous = Object.fromEntries(
        (Object.keys(profile) as (keyof Profile)[]).map((key) => {
          const value = existing[key];
          return [key, value instanceof Date ? iso(value) : value];
        }),
      );
      await audit(tx, actor, "employee.update", id, previous, snapshot(profile));
    }),
    DUPLICATE_PROFILE,
  );
}

/** Soft delete (พ้นสภาพ): sets endDate. The row, its salary history and payslips stay. */
export async function endEmployment(
  db: PrismaClient,
  actor: Actor,
  id: string,
  input: unknown,
  env: Env = process.env,
) {
  assertAllowed(canManageEmployees(actor));
  // Ending your own record would lock you out, possibly leaving no HR at all.
  assertAllowed(actor.employeeId !== id, "บันทึกการพ้นสภาพของตัวเองไม่ได้");
  const { endDate } = parseInput(endEmploymentSchema, input);

  await db.$transaction(async (tx) => {
    const existing = await tx.employee.findUnique({
      where: { id },
      select: { startDate: true, user: { select: { email: true } } },
    });
    if (!existing) throw new NotFoundError("ไม่พบพนักงาน");
    assertAllowed(!(existing.user && isProtectedDemoAccount(existing.user.email, env)), DEMO_ACCOUNT_PROTECTED);
    if (endDate < existing.startDate) {
      throw new ValidationError({ endDate: "วันสุดท้ายของการทำงานต้องไม่ก่อนวันเริ่มงาน" });
    }
    // Same rule as salary changes and start dates: a closed month's payroll must not change after the fact.
    await assertPayrollOpen(tx, endDate, "endDate");
    // Conditional update: of two concurrent requests, only one succeeds.
    const { count } = await tx.employee.updateMany({ where: { id, endDate: null }, data: { endDate } });
    if (count === 0) throw new ValidationError({ form: "พนักงานคนนี้ถูกบันทึกการพ้นสภาพแล้ว" });
    await audit(tx, actor, "employee.end", id, { endDate: null }, { endDate: iso(endDate) });
  });
}

const DUPLICATE_SALARY = { effectiveDate: "มีรายการเงินเดือนในวันที่นี้แล้ว" };

/** Adds a salary history row. Existing rows are never edited. */
export async function addSalaryChange(db: PrismaClient, actor: Actor, employeeId: string, input: unknown) {
  assertAllowed(canManageEmployees(actor));
  const { effectiveDate, baseSalary } = parseInput(salaryChangeSchema, input);
  assertSalaryFloor(baseSalary, effectiveDate);

  await explainDuplicates(
    db.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({
        where: { id: employeeId },
        select: { startDate: true, endDate: true },
      });
      if (!employee) throw new NotFoundError("ไม่พบพนักงาน");
      if (effectiveDate < employee.startDate) {
        throw new ValidationError({ effectiveDate: "วันที่มีผลต้องไม่ก่อนวันเริ่มงาน" });
      }
      if (employee.endDate && effectiveDate > employee.endDate) {
        throw new ValidationError({ effectiveDate: "วันที่มีผลต้องไม่หลังวันสุดท้ายของการทำงาน" });
      }

      await assertPayrollOpen(tx, effectiveDate, "effectiveDate");

      const previous = await tx.salaryChange.findFirst({
        where: { employeeId, effectiveDate: { lte: effectiveDate } },
        orderBy: { effectiveDate: "desc" },
      });
      if (previous && iso(previous.effectiveDate) === iso(effectiveDate)) throw new ValidationError(DUPLICATE_SALARY);

      await tx.salaryChange.create({ data: { employeeId, effectiveDate, baseSalarySatang: baseSalary } });
      await audit(
        tx,
        actor,
        "salary.change",
        employeeId,
        previous
          ? { effectiveDate: iso(previous.effectiveDate), baseSalarySatang: previous.baseSalarySatang }
          : null,
        { effectiveDate: iso(effectiveDate), baseSalarySatang: baseSalary },
      );
    }),
    DUPLICATE_SALARY,
  );
}
