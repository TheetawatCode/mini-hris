/**
 * docs/TEST_PLAN.md section 4, permission table, at the policy level against real rows.
 * Each service (M2 employees, M3 leave, M5 payroll) adds its own enforcement tests on top.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { type Actor, loadActor } from "@/server/auth/actor";
import {
  canApprovePayroll,
  canCalculatePayroll,
  canDecideLeave,
  canLockPayroll,
  canManageEmployees,
  canManageOwnLeave,
  canViewPayslip,
} from "@/server/auth/policy";
import { db, setupTestDb } from "./db";
import { makeDepartment, makeEmployee, makeLeave, makePayrollRun } from "./factories";

setupTestDb();

const NOW = new Date("2026-12-07T00:00:00.000Z"); // business today

type Column = "EMPLOYEE" | "MANAGER_OWN_TEAM" | "MANAGER_OTHER_TEAM" | "HR";

let actors: Record<Column, Actor>;
/** The subject of each row: a member of the "own team" manager's team. */
let teamMember: Actor;
let hr2: Actor;

async function fromDb(userId: string): Promise<Actor> {
  const actor = await loadActor(db, userId, NOW);
  if (!actor) throw new Error("actor not loaded");
  return actor;
}

/** The facts a leave service would load before asking the policy. */
async function leaveFacts(leaveId: string) {
  const leave = await db.leaveRequest.findUniqueOrThrow({
    where: { id: leaveId },
    select: { employeeId: true, employee: { select: { managerId: true } } },
  });
  return { employeeId: leave.employeeId, requesterManagerId: leave.employee.managerId };
}

beforeEach(async () => {
  const sales = await makeDepartment("ขาย");
  const tech = await makeDepartment("เทคโนโลยี");
  const hrDept = await makeDepartment("บุคคล");

  const ownManager = await makeEmployee({ role: "MANAGER", departmentId: sales.id });
  const otherManager = await makeEmployee({ role: "MANAGER", departmentId: tech.id });
  const member = await makeEmployee({ departmentId: sales.id, managerId: ownManager.employee.id });
  const colleague = await makeEmployee({ departmentId: sales.id, managerId: ownManager.employee.id });
  const hrA = await makeEmployee({ role: "HR", departmentId: hrDept.id });
  const hrB = await makeEmployee({ role: "HR", departmentId: hrDept.id });

  actors = {
    EMPLOYEE: await fromDb(colleague.user.id),
    MANAGER_OWN_TEAM: await fromDb(ownManager.user.id),
    MANAGER_OTHER_TEAM: await fromDb(otherManager.user.id),
    HR: await fromDb(hrA.user.id),
  };
  teamMember = await fromDb(member.user.id);
  hr2 = await fromDb(hrB.user.id);
});

const columns: Column[] = ["EMPLOYEE", "MANAGER_OWN_TEAM", "MANAGER_OTHER_TEAM", "HR"];

describe("ยื่น/ยกเลิกใบลาตัวเอง: ✓ ✓ ✓ ✓", () => {
  it.each(columns)("%s may manage their own leave", async (column) => {
    const actor = actors[column];
    const leave = await makeLeave(actor.employeeId!);
    expect(canManageOwnLeave(actor, leave.employeeId)).toBe(true);
  });

  it.each(columns)("%s may not submit or cancel someone else's leave", async (column) => {
    const leave = await makeLeave(teamMember.employeeId!);
    expect(canManageOwnLeave(actors[column], leave.employeeId)).toBe(false);
  });
});

describe("อนุมัติใบลา: ✗ ✓ ✗ ✓", () => {
  const expected: Record<Column, boolean> = {
    EMPLOYEE: false,
    MANAGER_OWN_TEAM: true,
    MANAGER_OTHER_TEAM: false,
    HR: true,
  };
  it.each(columns)("%s deciding a team member's leave", async (column) => {
    const leave = await makeLeave(teamMember.employeeId!);
    expect(canDecideLeave(actors[column], await leaveFacts(leave.id))).toBe(expected[column]);
  });
});

describe("อนุมัติใบลาตัวเอง: ✗ ✗ ✗ ✗", () => {
  it.each(columns)("%s may not decide their own leave", async (column) => {
    const actor = actors[column];
    const leave = await makeLeave(actor.employeeId!);
    expect(canDecideLeave(actor, await leaveFacts(leave.id))).toBe(false);
  });

  it("a manager whose record points at themself still cannot approve their own leave", async () => {
    const actor = actors.MANAGER_OWN_TEAM;
    await db.employee.update({ where: { id: actor.employeeId! }, data: { managerId: actor.employeeId } });
    const leave = await makeLeave(actor.employeeId!);
    expect(canDecideLeave(actor, await leaveFacts(leave.id))).toBe(false);
  });
});

describe("ดูสลิปคนอื่น: ✗ ✗ ✗ ✓", () => {
  const expected: Record<Column, boolean> = {
    EMPLOYEE: false,
    MANAGER_OWN_TEAM: false,
    MANAGER_OTHER_TEAM: false,
    HR: true,
  };
  it.each(columns)("%s viewing a team member's payslip", (column) => {
    expect(canViewPayslip(actors[column], teamMember.employeeId!)).toBe(expected[column]);
  });

  it.each(columns)("%s may view their own payslip", (column) => {
    const actor = actors[column];
    expect(canViewPayslip(actor, actor.employeeId!)).toBe(true);
  });
});

describe("CRUD พนักงาน: ✗ ✗ ✗ ✓", () => {
  it.each(columns)("%s", (column) => {
    expect(canManageEmployees(actors[column])).toBe(column === "HR");
  });
});

describe("calculate / approve / lock รอบ: ✗ ✗ ✗ ✓ (four-eyes)", () => {
  it.each(columns)("%s calculate and lock", (column) => {
    expect(canCalculatePayroll(actors[column])).toBe(column === "HR");
    expect(canLockPayroll(actors[column])).toBe(column === "HR");
  });

  it.each(columns)("%s approving a run another HR calculated", async (column) => {
    const run = await makePayrollRun();
    const calculated = await db.payrollRun.update({
      where: { id: run.id },
      data: { status: "CALCULATED", calculatedById: hr2.userId },
    });
    expect(canApprovePayroll(actors[column], calculated)).toBe(column === "HR");
  });

  it("HR cannot approve a run they calculated themself", async () => {
    const run = await db.payrollRun.update({
      where: { id: (await makePayrollRun()).id },
      data: { status: "CALCULATED", calculatedById: actors.HR.userId },
    });
    expect(canApprovePayroll(actors.HR, run)).toBe(false);
    expect(canApprovePayroll(hr2, run)).toBe(true);
  });

  it("a run nobody calculated cannot be approved", async () => {
    const run = await makePayrollRun();
    expect(canApprovePayroll(actors.HR, run)).toBe(false);
  });
});

describe("roles come from the database, not a stale session", () => {
  it("a demoted HR user loses HR rights at the next load", async () => {
    await db.user.update({ where: { id: actors.HR.userId }, data: { role: "EMPLOYEE" } });
    const reloaded = await fromDb(actors.HR.userId);
    expect(canManageEmployees(reloaded)).toBe(false);
  });
});
