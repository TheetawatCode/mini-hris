/**
 * Payroll run services (docs/TEST_PLAN.md §4 "รอบเงินเดือน", the payroll rows of the permission table,
 * and the M5 BACKLOG items). Business today is fixed to the demo day, Tue 15 Dec 2569.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { ForbiddenError } from "@/server/auth/errors";
import { SALARY_MONTH_LOCKED, addSalaryChange, createEmployee } from "@/server/services/employees";
import { NotFoundError, ValidationError } from "@/server/services/errors";
import { LEAVE_LOCKED, approveLeave } from "@/server/services/leave";
import {
  FOUR_EYES,
  RUN_STALE,
  approveRun,
  calculateRun,
  createNextRun,
  getPayslip,
  getRunDetail,
  listMyPayslips,
  listRuns,
  lockPayrollRun,
} from "@/server/services/payroll";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/server/db/generated/client";
import { PAYROLL_TRANSACTION } from "@/server/services/payroll";
import { db, setupTestDb } from "./db";
import { testDatabaseUrl } from "./test-database-url";
import { day, makeDepartment, makeLeave, makeLeaveType, makePaidEmployee, makeSalary } from "./factories";

setupTestDb();

const TODAY = day("2026-12-15");

async function failure(work: Promise<unknown>) {
  return work.then(
    () => {
      throw new Error("expected the call to fail");
    },
    (error: unknown) => error,
  );
}

async function formError(work: Promise<unknown>): Promise<string> {
  const error = await failure(work);
  expect(error).toBeInstanceOf(ValidationError);
  return (error as ValidationError).fieldErrors.form ?? JSON.stringify((error as ValidationError).fieldErrors);
}

let hr1: Awaited<ReturnType<typeof makePaidEmployee>>;
let hr2: Awaited<ReturnType<typeof makePaidEmployee>>;
let staff: Awaited<ReturnType<typeof makePaidEmployee>>;
let unpaid: Awaited<ReturnType<typeof makeLeaveType>>;

beforeEach(async () => {
  hr1 = await makePaidEmployee(30_000, { role: "HR" });
  hr2 = await makePaidEmployee(30_000, { role: "HR" });
  staff = await makePaidEmployee(30_000);
  unpaid = await makeLeaveType({ code: "UNPAID", paid: false, daysPerYear: 0 });
});

/** create → calculate (HR 1) → approve (HR 2) → lock: one month closed. */
async function closeMonth() {
  const run = await createNextRun(db, hr1.actor, TODAY);
  await calculateRun(db, hr1.actor, run.id);
  await approveRun(db, hr2.actor, run.id);
  return lockPayrollRun(db, hr2.actor, run.id);
}

const slipOf = (runId: string, employeeId: string) =>
  db.payslip.findUniqueOrThrow({ where: { runId_employeeId: { runId, employeeId } } });

describe("permissions (TEST_PLAN §4 table)", () => {
  it("EMPLOYEE and MANAGER cannot create, calculate, approve, lock or list runs", async () => {
    const manager = await makePaidEmployee(50_000, { role: "MANAGER" });
    const run = await createNextRun(db, hr1.actor, TODAY);
    for (const actor of [staff.actor, manager.actor]) {
      await expect(createNextRun(db, actor, TODAY)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(calculateRun(db, actor, run.id)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(approveRun(db, actor, run.id)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(lockPayrollRun(db, actor, run.id)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(listRuns(db, actor, TODAY)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(getRunDetail(db, actor, run.id)).rejects.toBeInstanceOf(ForbiddenError);
    }
  });

  it("four-eyes: the HR user who calculated cannot approve; a second HR user can", async () => {
    const run = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, run.id);
    const error = await failure(approveRun(db, hr1.actor, run.id));
    expect(error).toBeInstanceOf(ForbiddenError);
    expect((error as Error).message).toBe(FOUR_EYES);
    expect((await getRunDetail(db, hr1.actor, run.id)).actions).toMatchObject({ approve: false, approveBlocked: FOUR_EYES });

    await expect(approveRun(db, hr2.actor, run.id)).resolves.toMatchObject({ status: "APPROVED", approvedById: hr2.user.id });
  });

  it("four-eyes follows the latest calculation", async () => {
    const run = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, run.id);
    await calculateRun(db, hr2.actor, run.id);
    await expect(approveRun(db, hr2.actor, run.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(approveRun(db, hr1.actor, run.id)).resolves.toMatchObject({ status: "APPROVED" });
  });

  describe("payslips", () => {
    it("an employee sees only their own payslips of LOCKED runs; HR sees anyone's", async () => {
      const other = await makePaidEmployee(15_000);
      const manager = await makePaidEmployee(50_000, { role: "MANAGER" });
      await db.employee.update({ where: { id: other.employee.id }, data: { managerId: manager.employee.id } });
      const run = await closeMonth();
      const mine = await slipOf(run.id, staff.employee.id);
      const theirs = await slipOf(run.id, other.employee.id);

      await expect(getPayslip(db, staff.actor, mine.id)).resolves.toMatchObject({ id: mine.id, final: true });
      await expect(getPayslip(db, staff.actor, theirs.id)).rejects.toBeInstanceOf(NotFoundError);
      // Their own manager is no exception.
      await expect(getPayslip(db, manager.actor, theirs.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(getPayslip(db, hr1.actor, theirs.id)).resolves.toMatchObject({ id: theirs.id });
      expect((await listMyPayslips(db, staff.actor)).map((slip) => slip.id)).toEqual([mine.id]);
    });

    it("a payslip of a run not yet LOCKED is hidden from its owner but open to HR", async () => {
      const run = await createNextRun(db, hr1.actor, TODAY);
      await calculateRun(db, hr1.actor, run.id);
      const mine = await slipOf(run.id, staff.employee.id);
      await expect(getPayslip(db, staff.actor, mine.id)).rejects.toBeInstanceOf(NotFoundError);
      expect(await listMyPayslips(db, staff.actor)).toEqual([]);
      await expect(getPayslip(db, hr1.actor, mine.id)).resolves.toMatchObject({ final: false });
    });

    it("an unknown id is NotFound", async () => {
      await expect(getPayslip(db, hr1.actor, "nope")).rejects.toBeInstanceOf(NotFoundError);
    });
  });
});

describe("state machine", () => {
  it("refuses every out-of-order transition", async () => {
    const run = await createNextRun(db, hr1.actor, TODAY);
    expect(await formError(approveRun(db, hr2.actor, run.id))).toMatch(/อนุมัติ/);
    expect(await formError(lockPayrollRun(db, hr2.actor, run.id))).toMatch(/ปิดรอบ/); // DRAFT → LOCKED

    await calculateRun(db, hr1.actor, run.id);
    await formError(lockPayrollRun(db, hr2.actor, run.id)); // CALCULATED → LOCKED

    await approveRun(db, hr2.actor, run.id);
    await formError(calculateRun(db, hr1.actor, run.id)); // APPROVED → recalculate
    await formError(approveRun(db, hr2.actor, run.id));

    await lockPayrollRun(db, hr1.actor, run.id);
    await formError(calculateRun(db, hr1.actor, run.id));
    await formError(approveRun(db, hr2.actor, run.id));
    await formError(lockPayrollRun(db, hr1.actor, run.id));
  });

  it("an unknown run is NotFound", async () => {
    await expect(calculateRun(db, hr1.actor, "nope")).rejects.toBeInstanceOf(NotFoundError);
    await expect(getRunDetail(db, hr1.actor, "nope")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("writes one AuditLog row per transition", async () => {
    const run = await closeMonth();
    const rows = await db.auditLog.findMany({ where: { entity: "PayrollRun", entityId: run.id }, orderBy: { at: "asc" } });
    expect(rows.map((row) => [row.action, row.actorId])).toEqual([
      ["payroll.create", hr1.user.id],
      ["payroll.calculate", hr1.user.id],
      ["payroll.approve", hr2.user.id],
      ["payroll.lock", hr2.user.id],
    ]);
    expect(rows[1]!.after).toMatchObject({ status: "CALCULATED", payslips: 3 });
  });

  it("rolls everything back when the audit row cannot be written", async () => {
    const ghost: Actor = { ...hr1.actor, userId: "no-such-user" };
    await expect(createNextRun(db, ghost, TODAY)).rejects.toThrow();
    expect(await db.payrollRun.count()).toBe(0);

    const run = await createNextRun(db, hr1.actor, TODAY);
    await expect(calculateRun(db, ghost, run.id)).rejects.toThrow();
    expect(await db.payslip.count()).toBe(0);
    expect(await db.payrollRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({ status: "DRAFT" });
  });
});

describe("months run in order (SPEC §3.3)", () => {
  it("starts at January, then follows the latest LOCKED month", async () => {
    expect(await createNextRun(db, hr1.actor, TODAY)).toMatchObject({ year: 2026, month: 1, status: "DRAFT" });
    await formError(createNextRun(db, hr1.actor, TODAY)); // January still open
    const jan = await db.payrollRun.findFirstOrThrow();
    await calculateRun(db, hr1.actor, jan.id);
    await approveRun(db, hr2.actor, jan.id);
    expect(await formError(createNextRun(db, hr1.actor, TODAY))).toMatch(/ยังไม่ปิดรอบ/);
    await lockPayrollRun(db, hr2.actor, jan.id);
    expect(await createNextRun(db, hr1.actor, TODAY)).toMatchObject({ year: 2026, month: 2 });
  });

  it("not before the 1st of the month", async () => {
    await db.payrollRun.create({ data: { year: 2026, month: 12, status: "DRAFT" } });
    await db.payrollRun.update({ where: { year_month: { year: 2026, month: 12 } }, data: { status: "LOCKED" } });
    expect(await formError(createNextRun(db, hr1.actor, day("2026-12-31")))).toMatch(/วันที่ 1/);
    expect(await createNextRun(db, hr1.actor, day("2027-01-01"))).toMatchObject({ year: 2027, month: 1 });
    // …and there are no tax constants for 2570 yet: calculating says so rather than borrowing 2569's.
    const jan2570 = await db.payrollRun.findUniqueOrThrow({ where: { year_month: { year: 2027, month: 1 } } });
    expect(await formError(calculateRun(db, hr1.actor, jan2570.id))).toMatch(/ปีภาษี 2570/);
  });

  it("two HR users creating at once: one run", async () => {
    const results = await Promise.allSettled([createNextRun(db, hr1.actor, TODAY), createNextRun(db, hr2.actor, TODAY)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.payrollRun.count()).toBe(1);
  });

  it("listRuns offers the next month, or says why not", async () => {
    expect((await listRuns(db, hr1.actor, TODAY)).next).toEqual({ period: { year: 2026, month: 1 }, blocked: null });
    const run = await closeMonth();
    const list = await listRuns(db, hr1.actor, TODAY);
    expect(list.runs).toEqual([
      expect.objectContaining({ id: run.id, status: "LOCKED", headcount: 3, grossSatang: 9_000_000 }),
    ]);
    await createNextRun(db, hr1.actor, TODAY);
    expect((await listRuns(db, hr1.actor, TODAY)).next).toMatchObject({ period: null, blocked: expect.stringMatching(/ยังไม่ปิดรอบ/) });
  });
});

describe("calculate", () => {
  it("is idempotent: same data, same payslips, no duplicates", async () => {
    const run = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, run.id);
    const first = await db.payslip.findMany({ where: { runId: run.id }, orderBy: { id: "asc" } });
    await calculateRun(db, hr1.actor, run.id);
    const second = await db.payslip.findMany({ where: { runId: run.id }, orderBy: { id: "asc" } });
    expect(second).toEqual(first);
    expect(first).toHaveLength(3);
  });

  it("matches the engine for 30,000 a month in January (golden flat-30000)", async () => {
    const run = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, run.id);
    expect(await slipOf(run.id, staff.employee.id)).toMatchObject({
      baseSalarySatang: 3_000_000,
      grossSatang: 3_000_000,
      ssoSatang: 87_500,
      whtSatang: 16_458,
      whtShortfallSatang: 0,
      netSatang: 2_896_042,
      ytdGrossSatang: 0,
    });
  });

  it("unpaid leave APPROVED after calculating changes the payslip on recalculation", async () => {
    const run = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, run.id);
    // Mon 12 – Tue 13 Jan 2569.
    await makeLeave(staff.employee.id, { leaveTypeId: unpaid.id, startDate: "2026-01-12", endDate: "2026-01-13", status: "APPROVED" });
    await calculateRun(db, hr1.actor, run.id);
    expect(await slipOf(run.id, staff.employee.id)).toMatchObject({ unpaidDeductionSatang: 200_000, grossSatang: 2_800_000 });
  });

  it("counts only APPROVED unpaid leave, split by month when it crosses a month end", async () => {
    // Thu 29 Jan – Tue 3 Feb 2569: 2 days in January, 2 in February.
    await makeLeave(staff.employee.id, { leaveTypeId: unpaid.id, startDate: "2026-01-29", endDate: "2026-02-03", workingDays: "4", status: "APPROVED" });
    await makeLeave(hr2.employee.id, { leaveTypeId: unpaid.id, startDate: "2026-01-12", endDate: "2026-01-12", workingDays: "1", status: "PENDING" });
    const jan = await closeMonth();
    expect(await slipOf(jan.id, staff.employee.id)).toMatchObject({ unpaidDeductionSatang: 200_000 });
    expect((await slipOf(jan.id, staff.employee.id)).unpaidDays.toString()).toBe("2");
    expect(await slipOf(jan.id, hr2.employee.id)).toMatchObject({ unpaidDeductionSatang: 0 });

    const feb = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, feb.id);
    expect(await slipOf(feb.id, staff.employee.id)).toMatchObject({ unpaidDeductionSatang: 200_000 });
  });

  it("uses the salary in effect on the last day of the month, not pro-rated", async () => {
    await makeSalary(staff.employee.id, "2026-01-15", 40_000);
    await makeSalary(hr2.employee.id, "2026-02-01", 50_000);
    const run = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, run.id);
    expect(await slipOf(run.id, staff.employee.id)).toMatchObject({ baseSalarySatang: 4_000_000, grossSatang: 4_000_000 });
    expect(await slipOf(run.id, hr2.employee.id)).toMatchObject({ baseSalarySatang: 3_000_000 });
  });

  it("year-to-date = sum of the LOCKED payslips of the earlier months", async () => {
    await makeSalary(staff.employee.id, "2026-02-01", 50_000);
    const jan = await closeMonth();
    const feb = await closeMonth();
    const mar = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, mar.id);
    const [a, b, c] = await Promise.all([jan, feb, mar].map((run) => slipOf(run.id, staff.employee.id)));
    expect(c).toMatchObject({
      ytdGrossSatang: a!.grossSatang + b!.grossSatang,
      ytdSsoSatang: a!.ssoSatang + b!.ssoSatang,
      ytdWhtSatang: a!.whtSatang + b!.whtSatang,
    });
    expect(b!.ytdGrossSatang).toBe(a!.grossSatang);
  });

  it("no payslip for someone who left before the month; ssoEnrolled false → SSO 0", async () => {
    const left = await makePaidEmployee(30_000, { endDate: "2025-12-31" });
    const notInsured = await makePaidEmployee(30_000, { ssoEnrolled: false });
    const startsLater = await makePaidEmployee(30_000, { startDate: "2026-02-01" });
    const run = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, run.id);
    const ids = (await db.payslip.findMany({ where: { runId: run.id } })).map((slip) => slip.employeeId);
    expect(ids).not.toContain(left.employee.id);
    expect(ids).not.toContain(startsLater.employee.id);
    expect(await slipOf(run.id, notInsured.employee.id)).toMatchObject({ ssoSatang: 0 });
  });

  it("removes the payslip of someone no longer on the month's payroll when recalculating", async () => {
    const run = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, run.id);
    await db.employee.update({ where: { id: staff.employee.id }, data: { endDate: day("2025-12-31") } });
    await calculateRun(db, hr1.actor, run.id);
    expect(await db.payslip.count({ where: { runId: run.id } })).toBe(2);
  });

  it("updates changed payslips in place and adds new people in the same recalculation (M7b batch write)", async () => {
    const run = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, run.id);
    const before = await slipOf(run.id, staff.employee.id);
    await makeLeave(staff.employee.id, { leaveTypeId: unpaid.id, status: "APPROVED", startDate: "2026-01-12", endDate: "2026-01-13" });
    const newcomer = await makePaidEmployee(15_000);
    await calculateRun(db, hr1.actor, run.id);

    const after = await slipOf(run.id, staff.employee.id);
    expect(after.id).toBe(before.id);
    expect(after.unpaidDays.toString()).toBe("2");
    expect(after).toMatchObject({ unpaidDeductionSatang: 200_000, grossSatang: 2_800_000 });
    expect(await slipOf(run.id, newcomer.employee.id)).toMatchObject({ grossSatang: 1_500_000, ssoSatang: 75_000 });
    expect(await db.payslip.count({ where: { runId: run.id } })).toBe(4);
  });

  it("talks to the database a fixed number of times whatever the head count (M7b)", async () => {
    const counted = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }), log: [{ emit: "event", level: "query" }] });
    let statements = 0;
    counted.$on("query", () => statements++);
    const countCalculate = async (runId: string) => {
      statements = 0;
      await calculateRun(counted, hr1.actor, runId);
      return statements;
    };
    try {
      const run = await createNextRun(db, hr1.actor, TODAY);
      const fewFirst = await countCalculate(run.id); // 3 people, all new payslips
      const fewAgain = await countCalculate(run.id); // 3 people, all updated
      for (let i = 0; i < 12; i++) await makePaidEmployee(20_000 + i * 1_000);
      const many = await countCalculate(run.id); // 15 people: 3 updated, 12 new
      expect(await db.payslip.count({ where: { runId: run.id } })).toBe(15);
      expect(many).toBe(fewFirst);
      expect(fewAgain).toBeLessThan(fewFirst); // no insert when everyone already has a payslip
      expect(many).toBeLessThanOrEqual(13);
    } finally {
      await counted.$disconnect();
    }
  });

  it("refuses a negative net, naming the employee, and writes nothing", async () => {
    // A salary below the 1,650 floor, written straight to the DB (the service refuses it, see below).
    const tiny = await makePaidEmployee(50);
    const run = await createNextRun(db, hr1.actor, TODAY);
    expect(await formError(calculateRun(db, hr1.actor, run.id))).toContain(tiny.employee.code);
    expect(await db.payslip.count()).toBe(0);
    expect(await db.payrollRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({ status: "DRAFT" });
  });
});

describe("approve", () => {
  it("refuses when the data changed since calculating", async () => {
    const run = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, run.id);
    await makeLeave(staff.employee.id, { leaveTypeId: unpaid.id, startDate: "2026-01-12", endDate: "2026-01-12", workingDays: "1", status: "APPROVED" });
    expect(await formError(approveRun(db, hr2.actor, run.id))).toBe(RUN_STALE);
    await calculateRun(db, hr1.actor, run.id);
    await expect(approveRun(db, hr2.actor, run.id)).resolves.toMatchObject({ status: "APPROVED" });
  });

  it("after approval, leave and salary in that month cannot change", async () => {
    const leave = await makeLeave(staff.employee.id, { leaveTypeId: unpaid.id, startDate: "2026-01-20", endDate: "2026-01-20", workingDays: "1" });
    const run = await createNextRun(db, hr1.actor, TODAY);
    await calculateRun(db, hr1.actor, run.id);
    await approveRun(db, hr2.actor, run.id);

    const leaveError = await failure(approveLeave(db, hr1.actor, leave.id));
    expect((leaveError as ValidationError).fieldErrors).toEqual({ form: LEAVE_LOCKED });
    const salaryError = await failure(addSalaryChange(db, hr1.actor, staff.employee.id, { effectiveDate: "2026-01-20", baseSalary: "40,000" }));
    expect((salaryError as ValidationError).fieldErrors).toEqual({ effectiveDate: SALARY_MONTH_LOCKED });
    // February is still open.
    await expect(addSalaryChange(db, hr1.actor, staff.employee.id, { effectiveDate: "2026-02-01", baseSalary: "40,000" })).resolves.toBeUndefined();
  });
});

describe("warnings before approval", () => {
  it("lists capped withholding, PENDING unpaid leave and mid-month starters/leavers", async () => {
    // 1,000,000 baht with every working day of January unpaid: withholding due exceeds what is left (A8).
    const rich = await makePaidEmployee(1_000_000);
    await makeLeave(rich.employee.id, { leaveTypeId: unpaid.id, startDate: "2026-01-01", endDate: "2026-01-31", workingDays: "22", status: "APPROVED" });
    await makeLeave(staff.employee.id, { leaveTypeId: unpaid.id, startDate: "2026-01-29", endDate: "2026-02-03", workingDays: "4", status: "PENDING" });
    const joiner = await makePaidEmployee(20_000, { startDate: "2026-01-16" });
    const leaver = await makePaidEmployee(20_000, { endDate: "2026-01-20" });

    const run = await createNextRun(db, hr1.actor, TODAY);
    expect((await getRunDetail(db, hr1.actor, run.id)).warnings).toEqual([]);
    await calculateRun(db, hr1.actor, run.id);

    const { warnings, totals, payslips } = await getRunDetail(db, hr1.actor, run.id);
    expect(warnings.map((w) => [w.kind, w.people.map((p) => p.code)])).toEqual([
      ["WHT_CAPPED", [rich.employee.code]],
      ["PENDING_UNPAID", [staff.employee.code]],
      ["PART_MONTH", [joiner.employee.code, leaver.employee.code]],
    ]);
    expect(warnings[1]!.people[0]!.detail).toBe("2.0 วัน");
    expect(warnings[2]!.people.map((p) => p.detail)).toEqual(["เริ่มงาน 16 ม.ค. 2569", "ทำงานวันสุดท้าย 20 ม.ค. 2569"]);
    expect(totals.netSatang).toBe(payslips.reduce((sum, slip) => sum + slip.netSatang, 0));
  });
});

describe("a LOCKED run is immutable at the DB level (trigger from M1)", () => {
  it("rejects updating or deleting its payslips and the run itself", async () => {
    const run = await closeMonth();
    const slip = await slipOf(run.id, staff.employee.id);
    await expect(db.payslip.update({ where: { id: slip.id }, data: { netSatang: 1 } })).rejects.toThrow(/LOCKED/);
    await expect(db.payslip.delete({ where: { id: slip.id } })).rejects.toThrow(/LOCKED/);
    await expect(db.payrollRun.update({ where: { id: run.id }, data: { status: "APPROVED" } })).rejects.toThrow(/LOCKED/);
  });
});

describe("base salary floor (SPEC §3.1)", () => {
  it("refuses less than ฿ 1,650.00 for a new employee or a salary change; accepts exactly 1,650", async () => {
    const department = await makeDepartment();
    const newcomer = {
      code: "NEW001",
      firstNameTh: "ทดลอง",
      lastNameTh: "สมมติ",
      email: "new001@example.com",
      departmentId: department.id,
      position: "ผู้ช่วย",
      role: "EMPLOYEE",
      startDate: "2027-01-04",
      ssoEnrolled: "on",
    };
    const tooLow = await failure(createEmployee(db, hr1.actor, { ...newcomer, baseSalary: "1,649.99" }, TODAY));
    expect((tooLow as ValidationError).fieldErrors).toEqual({ baseSalary: "เงินเดือนฐานต้องไม่ต่ำกว่า ฿ 1,650.00" });
    expect(await db.employee.count({ where: { code: "NEW001" } })).toBe(0);
    await expect(createEmployee(db, hr1.actor, { ...newcomer, baseSalary: "1,650" }, TODAY)).resolves.toBeTruthy();

    const change = await failure(addSalaryChange(db, hr1.actor, staff.employee.id, { effectiveDate: "2027-01-01", baseSalary: "1000" }));
    expect((change as ValidationError).fieldErrors).toEqual({ baseSalary: "เงินเดือนฐานต้องไม่ต่ำกว่า ฿ 1,650.00" });
  });
});

describe("transaction timeout", () => {
  it("calculate, approve and lock ask for more than Prisma's 5 s default (P2028 on a remote database)", async () => {
    expect(PAYROLL_TRANSACTION.timeout).toBeGreaterThan(5_000);
    const seen: unknown[] = [];
    const spy = new Proxy(db, {
      get(target, property, receiver) {
        if (property !== "$transaction") return Reflect.get(target, property, receiver);
        return (fn: never, options?: unknown) => {
          seen.push(options);
          return (target.$transaction as (fn: never, options?: unknown) => unknown)(fn, options);
        };
      },
    }) as PrismaClient;

    const run = await createNextRun(spy, hr1.actor, day("2026-01-05"));
    await calculateRun(spy, hr1.actor, run.id);
    await approveRun(spy, hr2.actor, run.id);
    await lockPayrollRun(spy, hr2.actor, run.id);
    // createNextRun is a quick single insert; the three transitions pass the long timeout.
    expect(seen.filter((options) => options === PAYROLL_TRANSACTION)).toHaveLength(3);
  });
});
