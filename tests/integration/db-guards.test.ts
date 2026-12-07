/** Rules the database enforces on its own, whatever the service layer does (CLAUDE.md rules 3–4). */
import { describe, expect, it } from "vitest";
import { db, setupTestDb } from "./db";
import { makeEmployee, makePayrollRun, makePayslip } from "./factories";

setupTestDb();

async function lockedRunWithPayslip() {
  const calculator = await makeEmployee({ role: "HR" });
  const approver = await makeEmployee({ role: "HR" });
  const run = await makePayrollRun();
  const payslip = await makePayslip(run.id, calculator.employee.id);
  await db.payrollRun.update({
    where: { id: run.id },
    data: {
      status: "LOCKED",
      calculatedById: calculator.user.id,
      approvedById: approver.user.id,
      lockedAt: new Date(),
    },
  });
  return { run, payslip, employeeId: approver.employee.id };
}

describe("four-eyes on payroll", () => {
  it("rejects a run approved by the person who calculated it", async () => {
    const hr = await makeEmployee({ role: "HR" });
    const run = await makePayrollRun();
    await expect(
      db.payrollRun.update({
        where: { id: run.id },
        data: { status: "APPROVED", calculatedById: hr.user.id, approvedById: hr.user.id },
      }),
    ).rejects.toThrow(/PayrollRun_four_eyes/);
  });

  it("accepts a run approved by a second HR user", async () => {
    const a = await makeEmployee({ role: "HR" });
    const b = await makeEmployee({ role: "HR" });
    const run = await makePayrollRun();
    await expect(
      db.payrollRun.update({
        where: { id: run.id },
        data: { status: "APPROVED", calculatedById: a.user.id, approvedById: b.user.id },
      }),
    ).resolves.toMatchObject({ status: "APPROVED" });
  });
});

describe("a LOCKED payroll run is immutable at the DB level", () => {
  it("blocks updating a payslip", async () => {
    const { payslip } = await lockedRunWithPayslip();
    await expect(
      db.payslip.update({ where: { id: payslip.id }, data: { netSatang: 1 } }),
    ).rejects.toThrow(/LOCKED/);
  });

  it("blocks deleting a payslip", async () => {
    const { payslip } = await lockedRunWithPayslip();
    await expect(db.payslip.delete({ where: { id: payslip.id } })).rejects.toThrow(/LOCKED/);
  });

  it("blocks adding a payslip", async () => {
    const { run, employeeId } = await lockedRunWithPayslip();
    await expect(makePayslip(run.id, employeeId)).rejects.toThrow(/LOCKED/);
  });

  it("blocks moving a payslip out of a locked run", async () => {
    const { payslip } = await lockedRunWithPayslip();
    const other = await makePayrollRun({ month: 11 });
    await expect(
      db.payslip.update({ where: { id: payslip.id }, data: { runId: other.id } }),
    ).rejects.toThrow(/LOCKED/);
  });

  it("blocks raw SQL too", async () => {
    const { payslip } = await lockedRunWithPayslip();
    await expect(
      db.$executeRaw`UPDATE "Payslip" SET "netSatang" = 0 WHERE "id" = ${payslip.id}`,
    ).rejects.toThrow(/LOCKED/);
  });

  it("blocks changing or unlocking the run", async () => {
    const { run } = await lockedRunWithPayslip();
    await expect(
      db.payrollRun.update({ where: { id: run.id }, data: { status: "APPROVED" } }),
    ).rejects.toThrow(/LOCKED/);
  });

  it("blocks deleting the run", async () => {
    const { run } = await lockedRunWithPayslip();
    await expect(db.payrollRun.delete({ where: { id: run.id } })).rejects.toThrow(/LOCKED/);
  });

  it("still allows payslip changes while the run is not locked", async () => {
    const hr = await makeEmployee({ role: "HR" });
    const run = await makePayrollRun();
    const payslip = await makePayslip(run.id, hr.employee.id);
    await expect(
      db.payslip.update({ where: { id: payslip.id }, data: { netSatang: 2_896_000 } }),
    ).resolves.toMatchObject({ netSatang: 2_896_000 });
  });
});

describe("value checks", () => {
  it("rejects a negative net pay", async () => {
    const hr = await makeEmployee({ role: "HR" });
    const run = await makePayrollRun();
    const payslip = await makePayslip(run.id, hr.employee.id);
    await expect(
      db.payslip.update({ where: { id: payslip.id }, data: { netSatang: -1 } }),
    ).rejects.toThrow(/Payslip_money_nonneg/);
  });

  it("rejects month 13", async () => {
    await expect(makePayrollRun({ month: 13 })).rejects.toThrow(/PayrollRun_month_range/);
  });

  it("rejects a second run for the same month", async () => {
    await makePayrollRun({ year: 2026, month: 12 });
    await expect(makePayrollRun({ year: 2026, month: 12 })).rejects.toThrow();
  });
});
