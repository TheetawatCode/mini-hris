/** Employee service (SPEC §3.1): happy paths, permissions (TEST_PLAN §4) and rule violations. */
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { ForbiddenError } from "@/server/auth/errors";
import {
  addSalaryChange,
  createEmployee,
  endEmployment,
  getEmployee,
  getEmployeeFormOptions,
  listEmployees,
  updateEmployee,
} from "@/server/services/employees";
import { NotFoundError, ValidationError } from "@/server/services/errors";
import { db, setupTestDb } from "./db";
import { day, makeDepartment, makeEmployee } from "./factories";

setupTestDb();

const TODAY = day("2026-12-07");

let hr: Actor;
let departmentId: string;

beforeEach(async () => {
  departmentId = (await makeDepartment("ขาย")).id;
  hr = (await makeEmployee({ role: "HR", departmentId })).actor;
});

const form = (overrides: Record<string, string | undefined> = {}) => ({
  code: "n001",
  firstNameTh: "ใหม่",
  lastNameTh: "สมมติ",
  email: "New.Person@example.com",
  departmentId,
  position: "พนักงานขาย",
  managerId: "",
  startDate: "2026-12-01",
  ssoEnrolled: "on",
  baseSalary: "30,000",
  ...overrides,
});

async function fieldErrors(work: Promise<unknown>): Promise<Record<string, string>> {
  const error = await work.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ValidationError);
  return (error as ValidationError).fieldErrors;
}

const counts = async () => ({
  employees: await db.employee.count(),
  salaries: await db.salaryChange.count(),
  audits: await db.auditLog.count(),
});

describe("permissions: CRUD พนักงาน ✗ ✗ ✗ ✓", () => {
  it.each(["EMPLOYEE", "MANAGER_OWN_TEAM", "MANAGER_OTHER_TEAM"] as const)(
    "%s is refused by every use case, and nothing is written",
    async (column) => {
      const caller = await makeEmployee({ role: column === "EMPLOYEE" ? "EMPLOYEE" : "MANAGER" });
      const target = await makeEmployee({
        managerId: column === "MANAGER_OWN_TEAM" ? caller.employee.id : null,
      });
      const before = await counts();
      const id = target.employee.id;
      const attempts = [
        () => listEmployees(db, caller.actor, {}, TODAY),
        () => getEmployee(db, caller.actor, id, TODAY),
        () => getEmployeeFormOptions(db, caller.actor, TODAY),
        () => createEmployee(db, caller.actor, form(), TODAY),
        () => updateEmployee(db, caller.actor, id, form(), TODAY),
        () => endEmployment(db, caller.actor, id, { endDate: "2026-12-31" }),
        () => addSalaryChange(db, caller.actor, id, { effectiveDate: "2027-01-01", baseSalary: "99999" }),
      ];
      for (const attempt of attempts) await expect(attempt()).rejects.toBeInstanceOf(ForbiddenError);
      expect(await counts()).toEqual(before);
    },
  );
});

describe("createEmployee", () => {
  it("stores the employee, the first salary and an audit row", async () => {
    const { id } = await createEmployee(db, hr, form(), TODAY);
    const row = await db.employee.findUniqueOrThrow({ where: { id }, include: { salaryChanges: true } });
    expect(row).toMatchObject({ code: "N001", email: "new.person@example.com", ssoEnrolled: true, managerId: null });
    expect(row.salaryChanges).toEqual([
      expect.objectContaining({ baseSalarySatang: 3_000_000, effectiveDate: day("2026-12-01") }),
    ]);
    const log = await db.auditLog.findFirstOrThrow({ where: { entityId: id } });
    expect(log).toMatchObject({ action: "employee.create", actorId: hr.userId, before: null });
    expect(log.after).toMatchObject({ code: "N001", baseSalarySatang: 3_000_000, startDate: "2026-12-01" });
  });

  it("reports each bad field", async () => {
    const errors = await fieldErrors(
      createEmployee(db, hr, form({ firstNameTh: " ", email: "nope", startDate: "2026-02-30", baseSalary: "0" }), TODAY),
    );
    expect(Object.keys(errors).sort()).toEqual(["baseSalary", "email", "firstNameTh", "startDate"]);
  });

  it("refuses a duplicate code or email", async () => {
    await createEmployee(db, hr, form(), TODAY);
    const errors = await fieldErrors(createEmployee(db, hr, form(), TODAY));
    expect(Object.keys(errors).sort()).toEqual(["code", "email"]);
  });

  it("refuses an unknown department and a manager who has left", async () => {
    const gone = await makeEmployee({ endDate: "2026-06-30" });
    const errors = await fieldErrors(
      createEmployee(db, hr, form({ departmentId: "nope", managerId: gone.employee.id }), TODAY),
    );
    expect(Object.keys(errors).sort()).toEqual(["departmentId", "managerId"]);
  });

  it("rolls everything back when the audit row cannot be written", async () => {
    const before = await counts();
    await expect(createEmployee(db, { ...hr, userId: "no-such-user" }, form(), TODAY)).rejects.toThrow();
    expect(await counts()).toEqual(before);
  });
});

describe("updateEmployee", () => {
  it("updates the profile and the login, never the salary history", async () => {
    const { employee, user } = await makeEmployee({ departmentId });
    await addSalaryChange(db, hr, employee.id, { effectiveDate: "2024-01-01", baseSalary: "20000" });
    await updateEmployee(
      db,
      hr,
      employee.id,
      form({ code: employee.code, startDate: "2024-01-01", ssoEnrolled: undefined, baseSalary: "99999" }),
      TODAY,
    );

    const row = await db.employee.findUniqueOrThrow({ where: { id: employee.id }, include: { salaryChanges: true } });
    expect(row).toMatchObject({ firstNameTh: "ใหม่", ssoEnrolled: false });
    expect(row.salaryChanges.map((change) => change.baseSalarySatang)).toEqual([2_000_000]);
    expect(await db.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({
      email: "new.person@example.com",
      name: "ใหม่ สมมติ",
    });
    const log = await db.auditLog.findFirstOrThrow({ where: { action: "employee.update" } });
    expect(log.before).toMatchObject({ ssoEnrolled: true, startDate: "2024-01-01" });
    expect(log.after).toMatchObject({ ssoEnrolled: false });
  });

  it("refuses a manager loop", async () => {
    const boss = await makeEmployee({ departmentId });
    const report = await makeEmployee({ departmentId, managerId: boss.employee.id });
    for (const managerId of [boss.employee.id, report.employee.id]) {
      const errors = await fieldErrors(
        updateEmployee(db, hr, boss.employee.id, form({ managerId, startDate: "2024-01-01" }), TODAY),
      );
      expect(errors).toHaveProperty("managerId");
    }
  });

  it("keeps an unchanged manager who has since left", async () => {
    const gone = await makeEmployee({ endDate: "2026-06-30" });
    const { employee } = await makeEmployee({ departmentId, managerId: gone.employee.id });
    await updateEmployee(
      db,
      hr,
      employee.id,
      form({ managerId: gone.employee.id, startDate: "2024-01-01" }),
      TODAY,
    );
    expect(await db.employee.findUniqueOrThrow({ where: { id: employee.id } })).toMatchObject({
      managerId: gone.employee.id,
    });
  });

  it("refuses another person's email and an unknown employee", async () => {
    const other = await makeEmployee();
    const { employee } = await makeEmployee({ departmentId });
    const errors = await fieldErrors(
      updateEmployee(db, hr, employee.id, form({ email: other.user.email, startDate: "2024-01-01" }), TODAY),
    );
    expect(errors).toHaveProperty("email");
    await expect(updateEmployee(db, hr, "nope", form(), TODAY)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("endEmployment (soft delete)", () => {
  it("sets endDate, keeps the row and writes an audit row", async () => {
    const { employee } = await makeEmployee();
    await endEmployment(db, hr, employee.id, { endDate: "2026-11-30" });
    expect(await db.employee.findUniqueOrThrow({ where: { id: employee.id } })).toMatchObject({
      endDate: day("2026-11-30"),
    });
    expect(await db.auditLog.findFirstOrThrow({ where: { action: "employee.end" } })).toMatchObject({
      entityId: employee.id,
      after: { endDate: "2026-11-30" },
    });
  });

  it("succeeds only once when sent twice at the same time", async () => {
    const { employee } = await makeEmployee();
    const results = await Promise.allSettled([
      endEmployment(db, hr, employee.id, { endDate: "2026-11-30" }),
      endEmployment(db, hr, employee.id, { endDate: "2026-12-31" }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await db.auditLog.count({ where: { action: "employee.end" } })).toBe(1);
  });

  it("refuses a date before the start date", async () => {
    const { employee } = await makeEmployee({ startDate: "2024-01-01" });
    const errors = await fieldErrors(endEmployment(db, hr, employee.id, { endDate: "2023-12-31" }));
    expect(errors).toHaveProperty("endDate");
  });

  it("does not let HR end their own employment", async () => {
    await expect(endEmployment(db, hr, hr.employeeId!, { endDate: "2026-12-31" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});

describe("addSalaryChange", () => {
  it("adds a row, leaves earlier rows alone and audits old → new", async () => {
    const { id } = await createEmployee(db, hr, form(), TODAY);
    const first = await db.salaryChange.findFirstOrThrow({ where: { employeeId: id } });
    await addSalaryChange(db, hr, id, { effectiveDate: "2027-01-01", baseSalary: "32,450.50" });

    const rows = await db.salaryChange.findMany({ where: { employeeId: id }, orderBy: { effectiveDate: "asc" } });
    expect(rows[0]).toEqual(first);
    expect(rows[1]).toMatchObject({ baseSalarySatang: 3_245_050 });
    const log = await db.auditLog.findFirstOrThrow({ where: { action: "salary.change" } });
    expect(log.before).toEqual({ effectiveDate: "2026-12-01", baseSalarySatang: 3_000_000 });
    expect(log.after).toEqual({ effectiveDate: "2027-01-01", baseSalarySatang: 3_245_050 });
  });

  it("refuses a second row on the same date instead of overwriting", async () => {
    const { id } = await createEmployee(db, hr, form(), TODAY);
    const errors = await fieldErrors(
      addSalaryChange(db, hr, id, { effectiveDate: "2026-12-01", baseSalary: "40000" }),
    );
    expect(errors).toHaveProperty("effectiveDate");
    expect(await db.salaryChange.findFirstOrThrow({ where: { employeeId: id } })).toMatchObject({
      baseSalarySatang: 3_000_000,
    });
  });

  it("refuses dates outside the employment period", async () => {
    const { employee } = await makeEmployee({ startDate: "2024-01-01", endDate: "2026-06-30" });
    for (const effectiveDate of ["2023-12-31", "2026-07-01"]) {
      const errors = await fieldErrors(addSalaryChange(db, hr, employee.id, { effectiveDate, baseSalary: "30000" }));
      expect(errors).toHaveProperty("effectiveDate");
    }
  });
});

describe("listEmployees", () => {
  it("searches and filters by department and status", async () => {
    const tech = await makeDepartment("เทคโนโลยี");
    const left = await makeEmployee({ departmentId: tech.id, endDate: "2026-12-06" });
    const lastDay = await makeEmployee({ departmentId: tech.id, endDate: "2026-12-07" });
    const codes = async (filters: Parameters<typeof listEmployees>[2]) =>
      (await listEmployees(db, hr, filters, TODAY)).map((row) => row.code);

    expect(await codes({})).toHaveLength(3);
    expect(await codes({ departmentId: tech.id })).toEqual([left.employee.code, lastDay.employee.code]);
    expect(await codes({ departmentId: tech.id, status: "ACTIVE" })).toEqual([lastDay.employee.code]);
    expect(await codes({ status: "ENDED" })).toEqual([left.employee.code]);
    expect(await codes({ q: `${left.employee.firstNameTh} สมมติ` })).toEqual([left.employee.code]);
    expect(await codes({ q: lastDay.employee.email.toUpperCase() })).toEqual([lastDay.employee.code]);
    expect(await codes({ q: "ไม่มีคนนี้" })).toEqual([]);
  });
});
