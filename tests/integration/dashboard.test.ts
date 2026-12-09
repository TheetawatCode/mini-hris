/** M6 reads: who the calendar and dashboard show, and who may read the audit log. */
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { ForbiddenError } from "@/server/auth/errors";
import { AUDIT_PAGE_SIZE, listAuditLog } from "@/server/services/audit";
import { getTeamCalendar } from "@/server/services/calendar";
import { getDashboard } from "@/server/services/dashboard";
import { db, setupTestDb } from "./db";
import { day, makeDepartment, makeEmployee, makeLeave, makeLeaveType } from "./factories";

setupTestDb();

const TODAY = day("2026-12-15");
const DECEMBER = { year: 2026, month: 12 };

let manager: Actor;
let employee: Actor;
let hr: Actor;
let ids: Record<"employee" | "sameDepartment" | "reportElsewhere" | "stranger", string>;

beforeEach(async () => {
  const sales = await makeDepartment("ขาย");
  const tech = await makeDepartment("เทคโนโลยี");
  const boss = await makeEmployee({ role: "MANAGER", departmentId: sales.id });
  const me = await makeEmployee({ departmentId: sales.id, managerId: boss.employee.id });
  const peer = await makeEmployee({ departmentId: sales.id });
  const report = await makeEmployee({ departmentId: tech.id, managerId: boss.employee.id });
  const stranger = await makeEmployee({ departmentId: tech.id });
  manager = boss.actor;
  employee = me.actor;
  hr = (await makeEmployee({ role: "HR" })).actor;
  ids = {
    employee: me.employee.id,
    sameDepartment: peer.employee.id,
    reportElsewhere: report.employee.id,
    stranger: stranger.employee.id,
  };
  const type = await makeLeaveType({ nameTh: "ลาป่วย" });
  for (const employeeId of Object.values(ids)) {
    await makeLeave(employeeId, { leaveTypeId: type.id, startDate: "2026-12-15", status: "APPROVED", workingDays: "1" });
  }
  // Never shown: not approved or pending.
  await makeLeave(ids.employee, { leaveTypeId: type.id, startDate: "2026-12-16", status: "REJECTED" });
  await makeLeave(ids.employee, { leaveTypeId: type.id, startDate: "2026-12-17", status: "DRAFT" });
});

const entries = async (actor: Actor) => (await getTeamCalendar(db, actor, DECEMBER)).flatMap((d) => d.entries);
const who = async (actor: Actor) => (await entries(actor)).map((entry) => entry.employeeId).sort();

describe("team calendar visibility", () => {
  it("employee: own department; the leave type only on their own leave", async () => {
    expect(await who(employee)).toEqual([ids.employee, ids.sameDepartment].sort());
    const types = Object.fromEntries((await entries(employee)).map((entry) => [entry.employeeId, entry.typeName]));
    expect(types).toEqual({ [ids.employee]: "ลาป่วย", [ids.sameDepartment]: null });
  });

  it("manager: direct reports, with leave types", async () => {
    expect(await who(manager)).toEqual([ids.employee, ids.reportElsewhere].sort());
    expect((await entries(manager))[0]?.typeName).toBe("ลาป่วย");
  });

  it("HR: everyone, with leave types", async () => {
    expect(await who(hr)).toEqual(Object.values(ids).sort());
    expect((await entries(hr))[0]?.typeName).toBe("ลาป่วย");
  });

  it("covers only working days of a leave that crosses the month, and marks holidays", async () => {
    await db.holiday.create({ data: { date: day("2026-12-31"), nameTh: "วันสิ้นปี" } });
    await makeLeave(ids.sameDepartment, { startDate: "2026-12-30", endDate: "2027-01-04", status: "PENDING" });
    const days = await getTeamCalendar(db, employee, DECEMBER);
    expect(days).toHaveLength(31);
    expect(days[29]?.entries).toMatchObject([{ status: "PENDING", half: null }]);
    expect(days[30]).toMatchObject({ holiday: "วันสิ้นปี", entries: [] });
  });
});

describe("dashboard", () => {
  it("counts today's leave in the actor's scope and gives approvals only to deciders", async () => {
    const mine = await getDashboard(db, employee, TODAY);
    expect(mine.onLeaveCount).toBe(2);
    expect(mine.approvals).toBeNull();
    expect(mine.latestPayslip).toBeNull();
    expect(mine.nextPayday).toEqual(day("2026-12-31"));
    expect((await getDashboard(db, manager, TODAY)).approvals).toEqual([]);
    expect((await getDashboard(db, hr, TODAY)).onLeaveCount).toBe(4);
  });

  describe("vacation card", () => {
    // beforeEach gives the employee no vacation type; each case adds one.
    it("carries the balance while vacation is on", async () => {
      await makeLeaveType({ code: "VACATION", nameTh: "ลาพักร้อน", daysPerYear: 6 });
      const { vacation } = await getDashboard(db, employee, TODAY);
      expect(vacation).toMatchObject({ code: "VACATION", active: true, remaining: "6.0" });
    });

    it("is still there when vacation is switched off and unused, saying so (not missing)", async () => {
      await makeLeaveType({ code: "VACATION", nameTh: "ลาพักร้อน", daysPerYear: 6, active: false });
      const { vacation } = await getDashboard(db, employee, TODAY);
      expect(vacation).toMatchObject({ code: "VACATION", active: false });
    });

    it("is null only when there is no vacation type at all", async () => {
      expect((await getDashboard(db, employee, TODAY)).vacation).toBeNull();
    });

    it("is null for an account without an employee record", async () => {
      await makeLeaveType({ code: "VACATION", nameTh: "ลาพักร้อน", active: false });
      expect((await getDashboard(db, { ...employee, employeeId: null }, TODAY)).vacation).toBeNull();
    });
  });

  it("does not guess a payday for a year without settings", async () => {
    expect((await getDashboard(db, hr, day("2027-01-05"))).nextPayday).toBeNull();
  });
});

describe("audit log", () => {
  const log = (action: string, at: string, actorId = hr.userId) =>
    db.auditLog.create({ data: { actorId, action, entity: "Employee", entityId: ids.employee, after: {}, at: new Date(at) } });

  it("is for HR only", async () => {
    await expect(listAuditLog(db, employee, {})).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listAuditLog(db, manager, {})).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("filters by action, actor and Bangkok calendar day, newest first", async () => {
    // 00:30 and 23:30 on 15 Dec in Bangkok, then just after midnight on the 16th.
    await log("employee.create", "2026-12-14T17:30:00Z");
    await log("employee.update", "2026-12-15T16:30:00Z");
    await log("employee.update", "2026-12-15T17:30:00Z", manager.userId);

    const onDay = await listAuditLog(db, hr, { from: TODAY, to: TODAY });
    expect(onDay.entries.map((entry) => entry.action)).toEqual(["employee.update", "employee.create"]);
    expect((await listAuditLog(db, hr, { action: "employee.update" })).total).toBe(2);
    expect((await listAuditLog(db, hr, { actorId: manager.userId })).total).toBe(1);
    expect((await listAuditLog(db, hr, {})).actions).toEqual(["employee.create", "employee.update"]);
  });

  it("pages, and clamps a page number outside the range", async () => {
    for (let i = 0; i <= AUDIT_PAGE_SIZE; i++) await log("employee.update", `2026-12-01T00:00:${String(i).padStart(2, "0")}Z`);
    const second = await listAuditLog(db, hr, { page: 2 });
    expect([second.entries.length, second.pages]).toEqual([1, 2]);
    expect((await listAuditLog(db, hr, { page: 99 })).page).toBe(2);
    expect((await listAuditLog(db, hr, { page: Number.NaN })).page).toBe(1);
  });
});
