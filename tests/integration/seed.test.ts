import { describe, expect, it } from "vitest";
import { DEMO_ACCOUNTS } from "@/server/auth/demo";
import { authorizeDemo, authorizePassword } from "@/server/auth/credentials";
import { resetDemo } from "../../prisma/reset-demo";
import { seedDatabase } from "../../prisma/seed";
import { getLeaveFormData } from "@/server/services/leave";
import { db, setupTestDb } from "./db";
import { testDatabaseUrl } from "./test-database-url";

setupTestDb();

const NOW = new Date("2026-12-07T00:00:00.000Z"); // business today
const PASSWORD = "seed-test-password";

describe("seed (docs/TEST_PLAN.md section 7)", () => {
  // Regression (PR #14): every leave type looked inactive after reset-demo, so nobody could request leave.
  it.each([
    ["seed", () => seedDatabase(db, { password: PASSWORD })],
    ["reset-demo", () => resetDemo(db, { password: PASSWORD }, { DATABASE_URL: testDatabaseUrl(), DEMO_MODE: "true" }, () => {})],
  ])("after %s every leave type is active, and an employee can pick all 4", async (_, run) => {
    await run();
    const types = await db.leaveType.findMany({ orderBy: { code: "asc" } });
    expect(types.map((type) => [type.code, type.active])).toEqual([
      ["PERSONAL", true],
      ["SICK", true],
      ["UNPAID", true],
      ["VACATION", true],
    ]);
    const user = await db.user.findUniqueOrThrow({ where: { email: DEMO_ACCOUNTS.EMPLOYEE } });
    const actor = { userId: user.id, name: user.name, email: user.email, role: user.role, employeeId: user.employeeId };
    const form = await getLeaveFormData(db, actor, NOW);
    expect(form.types.map((type) => type.code).toSorted()).toEqual(["PERSONAL", "SICK", "UNPAID", "VACATION"]);
  });

  it("creates 3 departments and 15 people: 2 HR, 3 managers, 10 employees", async () => {
    await seedDatabase(db, { password: PASSWORD });

    expect(await db.department.count()).toBe(3);
    expect(await db.employee.count()).toBe(15);
    const roles = await db.user.groupBy({ by: ["role"], _count: true });
    expect(Object.fromEntries(roles.map((r) => [r.role, r._count]))).toEqual({ HR: 2, MANAGER: 3, EMPLOYEE: 10 });
  });

  it("covers the payroll golden salaries and the July raise", async () => {
    await seedDatabase(db, { password: PASSWORD });
    const salaries = new Set((await db.salaryChange.findMany()).map((s) => s.baseSalarySatang));
    for (const baht of [15_000, 30_000, 50_000, 120_000, 40_000]) expect(salaries).toContain(baht * 100);

    const raise = await db.salaryChange.findFirstOrThrow({ where: { baseSalarySatang: 4_000_000 } });
    expect(raise.effectiveDate.toISOString().slice(0, 10)).toBe("2026-07-01");
  });

  it("has vacation after 12 months and someone not yet eligible on the demo day (15 Dec 2569)", async () => {
    await seedDatabase(db, { password: PASSWORD });
    expect(await db.leaveType.findUniqueOrThrow({ where: { code: "VACATION" } })).toMatchObject({ minServiceMonths: 12 });
    const newcomers = await db.employee.findMany({ where: { startDate: { gt: new Date("2025-12-15T00:00:00.000Z") } } });
    expect(newcomers.map((e) => e.startDate.toISOString().slice(0, 10))).toEqual(["2025-12-22"]);
  });

  it("has 2 approved unpaid days in March 2569 for a 30,000 employee", async () => {
    await seedDatabase(db, { password: PASSWORD });
    const leave = await db.leaveRequest.findFirstOrThrow({
      where: { status: "APPROVED", leaveType: { code: "UNPAID" } },
      include: { employee: { include: { salaryChanges: true } } },
    });
    expect(leave.workingDays.toString()).toBe("2");
    expect(leave.startDate.toISOString().slice(0, 7)).toBe("2026-03");
    expect(leave.employee.salaryChanges.map((s) => s.baseSalarySatang)).toEqual([3_000_000]);
  });

  it("gives every manager-less person the MANAGER role and every report a manager", async () => {
    await seedDatabase(db, { password: PASSWORD });
    const employees = await db.employee.findMany({ include: { user: true } });
    for (const e of employees) {
      if (e.managerId === null) expect(e.user?.role).toBe("MANAGER");
      else expect(e.user?.role).not.toBe("MANAGER");
    }
  });

  it("uses only example.com addresses", async () => {
    await seedDatabase(db, { password: PASSWORD });
    const emails = (await db.user.findMany()).map((u) => u.email);
    expect(emails.every((e) => e.endsWith("@example.com"))).toBe(true);
  });

  it("makes the demo employee report to the demo manager", async () => {
    await seedDatabase(db, { password: PASSWORD });
    const employee = await db.user.findUniqueOrThrow({
      where: { email: DEMO_ACCOUNTS.EMPLOYEE },
      include: { employee: { include: { manager: { include: { user: true } } } } },
    });
    expect(employee.employee?.manager?.user?.email).toBe(DEMO_ACCOUNTS.MANAGER);
  });

  it("lets all three demo accounts and password login in, but not the former employee", async () => {
    await seedDatabase(db, { password: PASSWORD });
    for (const role of ["EMPLOYEE", "MANAGER", "HR"] as const) {
      expect(await authorizeDemo(db, { role }, NOW, { DEMO_MODE: "true" })).toMatchObject({ role });
    }
    expect(await authorizePassword(db, { email: DEMO_ACCOUNTS.HR, password: PASSWORD }, NOW)).not.toBeNull();
    expect(
      await authorizePassword(db, { email: "ratchanee.i@example.com", password: PASSWORD }, NOW),
    ).toBeNull();
  });

  it("db:reset-demo removes everything added since the seed", async () => {
    await seedDatabase(db, { password: PASSWORD });
    const employee = await db.employee.findUniqueOrThrow({ where: { code: "EMP007" } });
    await db.salaryChange.create({
      data: { employeeId: employee.id, effectiveDate: new Date("2026-11-01T00:00:00.000Z"), baseSalarySatang: 1 },
    });
    const leave = await db.leaveRequest.findFirstOrThrow();
    await db.leaveRequest.create({ data: { ...leave, id: "added-in-demo", employeeId: employee.id } });
    const hr = await db.user.findUniqueOrThrow({ where: { email: DEMO_ACCOUNTS.HR } });
    await db.auditLog.create({ data: { actorId: hr.id, action: "TEST", entity: "Employee", entityId: employee.id } });
    // A LOCKED run is protected by triggers; the demo reset must still clear it.
    await db.payrollRun.create({ data: { year: 2026, month: 12, status: "LOCKED" } });

    const messages: string[] = [];
    const env = { DEMO_MODE: "true", DATABASE_URL: testDatabaseUrl() };
    await resetDemo(db, { password: PASSWORD }, env, (message) => messages.push(message));

    const target = new URL(testDatabaseUrl());
    expect(messages).toEqual([
      `db:reset-demo: deleting all data on host "${target.hostname}", database "${target.pathname.slice(1)}"`,
    ]);

    expect(await db.employee.count()).toBe(15);
    expect(await db.salaryChange.count()).toBe(17);
    expect(await db.leaveRequest.count()).toBe(4);
    expect(await db.auditLog.count({ where: { action: "TEST" } })).toBe(0);
    // Only the seeded Jan–Nov runs, each with its four audit rows (create, calculate, approve, lock), plus the 6 sample rows.
    expect(await db.payrollRun.count()).toBe(11);
    expect(await db.payrollRun.count({ where: { month: 12 } })).toBe(0);
    expect(await db.auditLog.count()).toBe(50);
  });

  it("db:reset-demo says the database is half-seeded when the seed fails after the wipe", async () => {
    await seedDatabase(db, { password: PASSWORD });
    const broken = new Proxy(db, {
      get: (target, property, receiver) =>
        property === "department" ? { upsert: () => Promise.reject(new Error("seed failed")) } : Reflect.get(target, property, receiver),
    });
    const messages: string[] = [];
    const env = { DEMO_MODE: "true", DATABASE_URL: testDatabaseUrl() };
    await expect(resetDemo(broken, { password: PASSWORD }, env, (message) => messages.push(message))).rejects.toThrow("seed failed");
    expect(messages.at(-1)).toMatch(/FAILED after the data was deleted.*partly seeded.*again/);
    expect(await db.employee.count()).toBe(0);
  });

  it.each([undefined, "false"])("db:reset-demo refuses and keeps the data when DEMO_MODE=%s", async (mode) => {
    await seedDatabase(db, { password: PASSWORD });
    await expect(resetDemo(db, { password: PASSWORD }, { DEMO_MODE: mode })).rejects.toThrow(/DEMO_MODE/);
    expect(await db.employee.count()).toBe(15);
  });

  it("db:reset-demo refuses a remote host and keeps the data", async () => {
    await seedDatabase(db, { password: PASSWORD });
    const env = { DEMO_MODE: "true", DATABASE_URL: "postgresql://u:p@db.example.com/mini_hris" };
    await expect(resetDemo(db, { password: PASSWORD }, env)).rejects.toThrow(/ALLOW_REMOTE_RESET/);
    expect(await db.employee.count()).toBe(15);
  });

  it("db:reset-demo runs against a remote host with ALLOW_REMOTE_RESET=yes", async () => {
    await seedDatabase(db, { password: PASSWORD });
    await db.holiday.deleteMany();
    // `db` stays the test database; only the URL being judged is remote.
    const env = { DEMO_MODE: "true", DATABASE_URL: "postgresql://u:p@db.example.com/demo", ALLOW_REMOTE_RESET: "yes" };
    const messages: string[] = [];
    await resetDemo(db, { password: PASSWORD }, env, (message) => messages.push(message));
    expect(messages.join()).toContain('host "db.example.com", database "demo"');
    expect(await db.holiday.count()).toBe(22);
  });

  it("is idempotent", async () => {
    await seedDatabase(db, { password: PASSWORD });
    const payslips = await db.payslip.count();
    await seedDatabase(db, { password: PASSWORD });
    expect(await db.employee.count()).toBe(15);
    expect(await db.payrollRun.count({ where: { status: "LOCKED" } })).toBe(11);
    expect(await db.payslip.count()).toBe(payslips);
    expect(await db.salaryChange.count()).toBe(17);
    expect(await db.leaveRequest.count()).toBe(4);
    expect(await db.holiday.count()).toBe(22);
    expect(await db.auditLog.count()).toBe(50);
    expect((await db.employee.findUniqueOrThrow({ where: { code: "EMP013" } })).position).toBe("นักออกแบบประสบการณ์ผู้ใช้อาวุโส");
  });

  it("makes sample audit rows through the services, clear of the locked months", async () => {
    await seedDatabase(db, { password: PASSWORD });
    const sample = await db.auditLog.findMany({ where: { entity: { not: "PayrollRun" } } });
    expect(sample.map((row) => row.action).toSorted()).toEqual([
      "employee.update",
      "leave.approve",
      "leave.reject",
      "leave.submit",
      "leave.submit",
      "salary.change",
    ]);
    // Nothing touches Jan–Nov 2569: leave in December, the raise from 1 Jan 2570.
    const leave = await db.leaveRequest.findMany({ where: { id: { notIn: ["seed-leave-unpaid-march", "seed-leave-pending-december"] } } });
    expect(leave.map((row) => row.startDate.toISOString().slice(0, 10)).toSorted()).toEqual(["2026-12-17", "2026-12-18"]);
    expect(await db.salaryChange.count({ where: { effectiveDate: { gt: new Date("2026-12-31T00:00:00.000Z") } } })).toBe(1);
    expect((await db.leaveRequest.findFirstOrThrow({ where: { status: "REJECTED" } })).decisionNote).toContain("ใบรับรองแพทย์");
  });
});
