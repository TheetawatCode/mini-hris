/**
 * Settings services (M6b, SPEC §3.2, §7 /hr/settings): leave types and holidays, HR only.
 * Business today is Tue 15 Dec 2569. Every refusal writes nothing, not even an audit row.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { ForbiddenError } from "@/server/auth/errors";
import { listAuditLog } from "@/server/services/audit";
import { ValidationError } from "@/server/services/errors";
import { TYPE_INACTIVE, approveLeave, listMyLeave, previewLeave, saveLeaveDraft, submitLeave } from "@/server/services/leave";
import {
  DAYS_BELOW_HELD,
  HOLIDAY_DUPLICATE,
  HOLIDAY_HAS_LEAVE,
  HOLIDAY_MONTH_LOCKED,
  PAID_LOCKED,
  TYPE_HAS_LEAVE,
  createHoliday,
  deleteHoliday,
  deleteLeaveType,
  getSettings,
  setLeaveTypeActive,
  updateHoliday,
  updateLeaveType,
} from "@/server/services/settings";
import { db, setupTestDb } from "./db";
import { day, makeEmployee, makeLeave, makeLeaveType, makeLockedRun, makePayrollRun } from "./factories";

setupTestDb();

const TODAY = day("2026-12-15");

let hr: Awaited<ReturnType<typeof makeEmployee>>;
let member: Awaited<ReturnType<typeof makeEmployee>>;
let vacation: Awaited<ReturnType<typeof makeLeaveType>>;

beforeEach(async () => {
  hr = await makeEmployee({ role: "HR" });
  member = await makeEmployee({ startDate: "2020-01-01" });
  vacation = await makeLeaveType({ code: "VACATION", nameTh: "ลาพักร้อน", daysPerYear: 6, paid: true });
});

async function refusal(work: Promise<unknown>): Promise<ValidationError> {
  const error = await work.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ValidationError);
  return error as ValidationError;
}

const typeForm = (overrides: Record<string, string | undefined> = {}) => ({
  nameTh: "ลาพักร้อน",
  daysPerYear: "6",
  paid: "on",
  minServiceMonths: "0",
  requiresAttachmentAfterDays: "",
  ...overrides,
});

const snapshot = async () => ({
  types: await db.leaveType.findMany({ orderBy: { id: "asc" } }),
  holidays: await db.holiday.findMany({ orderBy: { id: "asc" } }),
  audits: await db.auditLog.count(),
});

async function approvedRun(year: number, month: number) {
  const run = await makePayrollRun({ year, month });
  return db.payrollRun.update({ where: { id: run.id }, data: { status: "APPROVED" } });
}

describe("permissions: settings are HR only", () => {
  it.each(["EMPLOYEE", "MANAGER"] as const)("%s is refused by every use case, and nothing is written", async (role) => {
    const caller = await makeEmployee({ role });
    const holiday = await db.holiday.create({ data: { date: day("2027-01-06"), nameTh: "วันหยุดทดสอบ" } });
    const unused = await makeLeaveType();
    const before = await snapshot();
    const attempts = [
      () => getSettings(db, caller.actor, 2027),
      () => updateLeaveType(db, caller.actor, vacation.id, typeForm({ daysPerYear: "10" }), TODAY),
      () => setLeaveTypeActive(db, caller.actor, vacation.id, false),
      () => deleteLeaveType(db, caller.actor, unused.id),
      () => createHoliday(db, caller.actor, { date: "2027-01-07", nameTh: "ใหม่" }),
      () => updateHoliday(db, caller.actor, holiday.id, { date: "2027-01-08", nameTh: "ย้าย" }),
      () => deleteHoliday(db, caller.actor, holiday.id),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toBeInstanceOf(ForbiddenError);
    expect(await snapshot()).toEqual(before);
  });

  it("HR reads every leave type and the holidays of the chosen year", async () => {
    await db.holiday.createMany({
      data: [
        { date: day("2026-12-31"), nameTh: "วันสิ้นปี" },
        { date: day("2027-01-01"), nameTh: "วันขึ้นปีใหม่" },
      ],
    });
    await makeLeave(member.employee.id, { leaveTypeId: vacation.id });
    await makeLockedRun(2026, 11);
    const settings = await getSettings(db, hr.actor, 2027);
    expect(settings.leaveTypes.map((row) => [row.code, row.requestCount])).toEqual([["VACATION", 1]]);
    expect(settings.holidays.map((row) => row.nameTh)).toEqual(["วันขึ้นปีใหม่"]);
    expect(settings.holidayYears.toSorted()).toEqual([2026, 2027]);
    expect(settings.closedThrough).toEqual(day("2026-11-30"));
  });
});

describe("leave types: edit", () => {
  it("HR edits every field, with an audit row of before and after", async () => {
    await updateLeaveType(
      db,
      hr.actor,
      vacation.id,
      typeForm({ nameTh: "ลาพักผ่อนประจำปี", daysPerYear: "10", minServiceMonths: "6", requiresAttachmentAfterDays: "5" }),
      TODAY,
    );
    const row = await db.leaveType.findUniqueOrThrow({ where: { id: vacation.id } });
    expect(row).toMatchObject({
      code: "VACATION",
      nameTh: "ลาพักผ่อนประจำปี",
      daysPerYear: 10,
      paid: true,
      minServiceMonths: 6,
      requiresAttachmentAfterDays: 5,
    });
    const audit = await db.auditLog.findFirstOrThrow({ where: { entity: "LeaveType", entityId: vacation.id } });
    expect(audit).toMatchObject({ actorId: hr.user.id, action: "leaveType.update" });
    expect(audit.before).toMatchObject({ nameTh: "ลาพักร้อน", daysPerYear: 6, requiresAttachmentAfterDays: null });
    expect(audit.after).toMatchObject({ nameTh: "ลาพักผ่อนประจำปี", daysPerYear: 10, requiresAttachmentAfterDays: 5 });
  });

  it.each([
    [{ nameTh: "" }, "nameTh", "กรุณากรอกชื่อประเภทการลา"],
    [{ daysPerYear: "-1" }, "daysPerYear", "สิทธิ์ต่อปีต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป"],
    [{ daysPerYear: "2.5" }, "daysPerYear", "สิทธิ์ต่อปีต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป"],
    [{ daysPerYear: "400" }, "daysPerYear", "สิทธิ์ต่อปีต้องไม่เกิน 366"],
    [{ minServiceMonths: "" }, "minServiceMonths", "กรุณากรอกอายุงานขั้นต่ำ"],
    [{ requiresAttachmentAfterDays: "0" }, "requiresAttachmentAfterDays", "จำนวนวันที่ต้องแนบไฟล์ต้องไม่น้อยกว่า 1"],
  ])("Zod refuses %o with a Thai message at the field", async (overrides, field, message) => {
    const before = await snapshot();
    const error = await refusal(updateLeaveType(db, hr.actor, vacation.id, typeForm(overrides), TODAY));
    expect(error.fieldErrors[field]).toBe(message);
    expect(await snapshot()).toEqual(before);
  });

  describe("paid cannot change while the type has PENDING/APPROVED leave in a closed month", () => {
    it.each(["APPROVED", "LOCKED"] as const)("run %s: refused, listing the requests", async (status) => {
      if (status === "LOCKED") await makeLockedRun(2026, 11);
      else await approvedRun(2026, 11);
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "APPROVED", startDate: "2026-11-10", endDate: "2026-11-11" });
      const before = await snapshot();
      const error = await refusal(updateLeaveType(db, hr.actor, vacation.id, typeForm({ paid: undefined }), TODAY));
      expect(error.fieldErrors.paid).toBe(PAID_LOCKED);
      expect(error.details).toEqual([
        `${member.employee.firstNameTh} สมมติ (${member.employee.code}) · ลาพักร้อน · 10 พ.ย. 2569 – 11 พ.ย. 2569 · อนุมัติแล้ว`,
      ]);
      expect(await snapshot()).toEqual(before);
    });

    it("leave only in open months: allowed", async () => {
      await makeLockedRun(2026, 11);
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "APPROVED" }); // 21–22 Dec
      await updateLeaveType(db, hr.actor, vacation.id, typeForm({ paid: undefined }), TODAY);
      expect((await db.leaveType.findUniqueOrThrow({ where: { id: vacation.id } })).paid).toBe(false);
    });

    it("REJECTED, CANCELLED or DRAFT leave in a closed month does not block", async () => {
      await makeLockedRun(2026, 11);
      for (const status of ["REJECTED", "CANCELLED", "DRAFT"] as const) {
        await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status, startDate: "2026-11-10" });
      }
      await updateLeaveType(db, hr.actor, vacation.id, typeForm({ paid: undefined }), TODAY);
    });

    it("other fields may change while paid stays the same", async () => {
      await makeLockedRun(2026, 11);
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "APPROVED", startDate: "2026-11-10" });
      await updateLeaveType(db, hr.actor, vacation.id, typeForm({ nameTh: "ลาพักร้อนประจำปี" }), TODAY);
    });
  });

  describe("daysPerYear cannot drop below days already held", () => {
    it("refused, listing each person and year over the new limit", async () => {
      // 5 days approved in 2569 (Mon 21 – Fri 25 Dec) and 2 pending in 2570.
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "APPROVED", startDate: "2026-12-21", endDate: "2026-12-25" });
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "PENDING", startDate: "2027-01-04", endDate: "2027-01-05" });
      const before = await snapshot();
      const error = await refusal(updateLeaveType(db, hr.actor, vacation.id, typeForm({ daysPerYear: "4" }), TODAY));
      expect(error.fieldErrors.daysPerYear).toBe(DAYS_BELOW_HELD);
      expect(error.details).toEqual([`${member.employee.firstNameTh} สมมติ (${member.employee.code}) · ปี 2569 ใช้หรือรออนุมัติแล้ว 5 วัน`]);
      expect(await snapshot()).toEqual(before);
    });

    it("down to exactly what is held: allowed", async () => {
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "APPROVED", startDate: "2026-12-21", endDate: "2026-12-25" });
      await updateLeaveType(db, hr.actor, vacation.id, typeForm({ daysPerYear: "5" }), TODAY);
    });

    it("last year's leave does not count", async () => {
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "APPROVED", startDate: "2025-12-15", endDate: "2025-12-19" });
      await updateLeaveType(db, hr.actor, vacation.id, typeForm({ daysPerYear: "1" }), TODAY);
    });

    it("unpaid types have no limit, so lowering is always allowed", async () => {
      const unpaid = await makeLeaveType({ paid: false, daysPerYear: 30 });
      await makeLeave(member.employee.id, { leaveTypeId: unpaid.id, status: "APPROVED", startDate: "2026-12-21", endDate: "2026-12-25" });
      await updateLeaveType(db, hr.actor, unpaid.id, typeForm({ paid: undefined, daysPerYear: "0" }), TODAY);
    });
  });

  it("an audit failure rolls the change back", async () => {
    const ghost: Actor = { ...hr.actor, userId: "no-such-user" };
    const before = await snapshot();
    await expect(updateLeaveType(db, ghost, vacation.id, typeForm({ daysPerYear: "10" }), TODAY)).rejects.toThrow();
    expect(await snapshot()).toEqual(before);
  });
});

describe("leave types: deactivate instead of delete", () => {
  it("a type with requests cannot be deleted, whatever their status", async () => {
    await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "CANCELLED" });
    const before = await snapshot();
    const error = await refusal(deleteLeaveType(db, hr.actor, vacation.id));
    expect(error.fieldErrors.form).toBe(TYPE_HAS_LEAVE);
    expect(await snapshot()).toEqual(before);
  });

  it("an unused type is deleted, with an audit row", async () => {
    const unused = await makeLeaveType({ code: "SPARE" });
    await deleteLeaveType(db, hr.actor, unused.id);
    expect(await db.leaveType.findUnique({ where: { id: unused.id } })).toBeNull();
    const audit = await db.auditLog.findFirstOrThrow({ where: { entityId: unused.id } });
    expect(audit).toMatchObject({ action: "leaveType.delete", after: null });
    expect(audit.before).toMatchObject({ code: "SPARE" });
  });

  it("deactivated: no new draft or submission; old requests stay; a pending one may still be decided", async () => {
    const manager = await makeEmployee({ role: "MANAGER" });
    await db.employee.update({ where: { id: member.employee.id }, data: { managerId: manager.employee.id } });
    const pending = await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "PENDING" });
    await setLeaveTypeActive(db, hr.actor, vacation.id, false);

    const leave = { leaveTypeId: vacation.id, startDate: "2027-01-04", endDate: "2027-01-04", reason: "พักผ่อน" };
    expect((await refusal(submitLeave(db, member.actor, leave))).fieldErrors.leaveTypeId).toBe(TYPE_INACTIVE);
    expect((await refusal(saveLeaveDraft(db, member.actor, leave))).fieldErrors.leaveTypeId).toBe(TYPE_INACTIVE);
    expect((await previewLeave(db, member.actor, leave)).problem).toBe(TYPE_INACTIVE);

    const mine = await listMyLeave(db, member.actor, TODAY);
    expect(mine.requests.map((row) => row.id)).toEqual([pending.id]);
    // Still holding 2 days this year, so the balance stays visible.
    expect(mine.balances.map((row) => row.code)).toEqual(["VACATION"]);

    await approveLeave(db, manager.actor, pending.id);
    expect((await db.leaveRequest.findUniqueOrThrow({ where: { id: pending.id } })).status).toBe("APPROVED");

    const actions = await db.auditLog.findMany({ where: { entity: "LeaveType" }, select: { action: true, before: true, after: true } });
    expect(actions).toEqual([{ action: "leaveType.deactivate", before: { active: true }, after: { active: false } }]);
  });

  it("an unused inactive type disappears from my balances; reactivating brings it back", async () => {
    await setLeaveTypeActive(db, hr.actor, vacation.id, false);
    expect((await listMyLeave(db, member.actor, TODAY)).balances).toEqual([]);
    await setLeaveTypeActive(db, hr.actor, vacation.id, true);
    expect((await listMyLeave(db, member.actor, TODAY)).balances.map((row) => row.code)).toEqual(["VACATION"]);
    await submitLeave(db, member.actor, { leaveTypeId: vacation.id, startDate: "2027-01-04", endDate: "2027-01-04", reason: "พักผ่อน" });
    expect(await db.auditLog.count({ where: { action: "leaveType.activate" } })).toBe(1);
  });

  it("setting the state it already has writes nothing", async () => {
    await setLeaveTypeActive(db, hr.actor, vacation.id, true);
    expect(await db.auditLog.count()).toBe(0);
  });
});

describe("holidays", () => {
  it("HR adds, renames, moves and deletes, each with an audit row", async () => {
    const { id } = await createHoliday(db, hr.actor, { date: "2027-01-06", nameTh: "วันหยุดพิเศษ" });
    await updateHoliday(db, hr.actor, id, { date: "2027-01-06", nameTh: "วันหยุดชดเชย" });
    await updateHoliday(db, hr.actor, id, { date: "2027-01-07", nameTh: "วันหยุดชดเชย" });
    await deleteHoliday(db, hr.actor, id);
    expect(await db.holiday.count()).toBe(0);
    const audits = await db.auditLog.findMany({ where: { entity: "Holiday", entityId: id }, orderBy: { at: "asc" } });
    expect(audits.map((row) => [row.action, row.before, row.after])).toEqual([
      ["holiday.create", null, { date: "2027-01-06", nameTh: "วันหยุดพิเศษ" }],
      ["holiday.update", { date: "2027-01-06", nameTh: "วันหยุดพิเศษ" }, { date: "2027-01-06", nameTh: "วันหยุดชดเชย" }],
      ["holiday.update", { date: "2027-01-06", nameTh: "วันหยุดชดเชย" }, { date: "2027-01-07", nameTh: "วันหยุดชดเชย" }],
      ["holiday.delete", { date: "2027-01-07", nameTh: "วันหยุดชดเชย" }, null],
    ]);
  });

  it.each([
    [{ date: "", nameTh: "x" }, "date", "กรุณาเลือกวันที่"],
    [{ date: "2027-02-30", nameTh: "x" }, "date", "วันที่ไม่ถูกต้อง"],
    [{ date: "2027-01-06", nameTh: " " }, "nameTh", "กรุณากรอกชื่อวันหยุด"],
  ])("Zod refuses %o", async (input, field, message) => {
    expect((await refusal(createHoliday(db, hr.actor, input))).fieldErrors[field]).toBe(message);
  });

  it("a second holiday on the same day is refused at the field", async () => {
    await createHoliday(db, hr.actor, { date: "2027-01-06", nameTh: "หนึ่ง" });
    const other = await createHoliday(db, hr.actor, { date: "2027-01-07", nameTh: "สอง" });
    expect((await refusal(createHoliday(db, hr.actor, { date: "2027-01-06", nameTh: "ซ้ำ" }))).fieldErrors.date).toBe(HOLIDAY_DUPLICATE);
    expect((await refusal(updateHoliday(db, hr.actor, other.id, { date: "2027-01-06", nameTh: "สอง" }))).fieldErrors.date).toBe(HOLIDAY_DUPLICATE);
  });

  describe.each(["APPROVED", "LOCKED"] as const)("no change in a month whose run is %s", (status) => {
    beforeEach(async () => {
      if (status === "LOCKED") await makeLockedRun(2026, 12);
      else await approvedRun(2026, 12);
    });

    it("add, rename, move out of, move into and delete are all refused; nothing is written", async () => {
      const closed = await db.holiday.create({ data: { date: day("2026-12-31"), nameTh: "วันสิ้นปี" } });
      const open = await db.holiday.create({ data: { date: day("2027-01-06"), nameTh: "เปิด" } });
      const before = await snapshot();
      expect((await refusal(createHoliday(db, hr.actor, { date: "2026-12-30", nameTh: "ใหม่" }))).fieldErrors.date).toBe(HOLIDAY_MONTH_LOCKED);
      // An earlier month with no run of its own is closed too.
      expect((await refusal(createHoliday(db, hr.actor, { date: "2026-10-01", nameTh: "ใหม่" }))).fieldErrors.date).toBe(HOLIDAY_MONTH_LOCKED);
      expect((await refusal(updateHoliday(db, hr.actor, closed.id, { date: "2026-12-31", nameTh: "ชื่อใหม่" }))).fieldErrors.form).toBe(HOLIDAY_MONTH_LOCKED);
      expect((await refusal(updateHoliday(db, hr.actor, closed.id, { date: "2027-01-08", nameTh: "วันสิ้นปี" }))).fieldErrors.form).toBe(HOLIDAY_MONTH_LOCKED);
      expect((await refusal(updateHoliday(db, hr.actor, open.id, { date: "2026-12-29", nameTh: "เปิด" }))).fieldErrors.date).toBe(HOLIDAY_MONTH_LOCKED);
      expect((await refusal(deleteHoliday(db, hr.actor, closed.id))).fieldErrors.form).toBe(HOLIDAY_MONTH_LOCKED);
      expect(await snapshot()).toEqual(before);
      // The next month is open.
      await createHoliday(db, hr.actor, { date: "2027-01-07", nameTh: "ใหม่" });
    });
  });

  describe("a holiday under PENDING or APPROVED leave is refused with the affected requests", () => {
    it.each(["PENDING", "APPROVED"] as const)("%s leave: add refused, working days untouched", async (status) => {
      // Mon 4 – Fri 8 Jan 2570, 5 days.
      const leave = await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status, startDate: "2027-01-04", endDate: "2027-01-08", workingDays: "5" });
      const before = await snapshot();
      const error = await refusal(createHoliday(db, hr.actor, { date: "2027-01-06", nameTh: "วันหยุดพิเศษ" }));
      expect(error.fieldErrors.date).toBe(HOLIDAY_HAS_LEAVE);
      expect(error.details).toEqual([
        `${member.employee.firstNameTh} สมมติ (${member.employee.code}) · ลาพักร้อน · 4 ม.ค. 2570 – 8 ม.ค. 2570 · ${status === "PENDING" ? "รออนุมัติ" : "อนุมัติแล้ว"}`,
      ]);
      expect(await snapshot()).toEqual(before);
      expect((await db.leaveRequest.findUniqueOrThrow({ where: { id: leave.id } })).workingDays.toString()).toBe("5");
    });

    it("delete and move are checked on the old day and the new day", async () => {
      const holiday = await db.holiday.create({ data: { date: day("2027-01-06"), nameTh: "วันหยุด" } });
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "APPROVED", startDate: "2027-01-04", endDate: "2027-01-08", workingDays: "4" });
      expect((await refusal(deleteHoliday(db, hr.actor, holiday.id))).fieldErrors.form).toBe(HOLIDAY_HAS_LEAVE);
      expect((await refusal(updateHoliday(db, hr.actor, holiday.id, { date: "2027-01-20", nameTh: "วันหยุด" }))).fieldErrors.form).toBe(HOLIDAY_HAS_LEAVE);
      const free = await db.holiday.create({ data: { date: day("2027-01-20"), nameTh: "อีกวัน" } });
      expect((await refusal(updateHoliday(db, hr.actor, free.id, { date: "2027-01-07", nameTh: "อีกวัน" }))).fieldErrors.date).toBe(HOLIDAY_HAS_LEAVE);
      // Renaming, same day, changes no working days.
      await updateHoliday(db, hr.actor, holiday.id, { date: "2027-01-06", nameTh: "ชื่อใหม่" });
    });

    it("lists every affected request", async () => {
      const other = await makeEmployee();
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "PENDING", startDate: "2027-01-06" });
      await makeLeave(other.employee.id, { leaveTypeId: vacation.id, status: "APPROVED", startDate: "2027-01-05", endDate: "2027-01-07" });
      const error = await refusal(createHoliday(db, hr.actor, { date: "2027-01-06", nameTh: "วันหยุด" }));
      expect(error.details).toHaveLength(2);
    });

    it("REJECTED, CANCELLED and DRAFT leave do not block, nor does a weekend inside a leave", async () => {
      for (const status of ["REJECTED", "CANCELLED", "DRAFT"] as const) {
        await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status, startDate: "2027-01-06" });
      }
      // Fri 8 – Mon 11 Jan, over the weekend.
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "APPROVED", startDate: "2027-01-08", endDate: "2027-01-11" });
      await createHoliday(db, hr.actor, { date: "2027-01-06", nameTh: "วันหยุด" });
      await createHoliday(db, hr.actor, { date: "2027-01-09", nameTh: "วันเสาร์" });
    });
  });

  it("a draft over a new holiday shows the new count on /leave; submitted leave keeps its stored count", async () => {
    // Draft Mon 4 – Fri 8 Jan 2570, saved as 5 days.
    await saveLeaveDraft(db, member.actor, { leaveTypeId: vacation.id, startDate: "2027-01-04", endDate: "2027-01-08", reason: "พักผ่อน" });
    const submitted = await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "REJECTED", startDate: "2027-01-04", endDate: "2027-01-08", workingDays: "5" });
    const before = (await listMyLeave(db, member.actor, TODAY)).requests;
    expect(before.find((row) => row.status === "DRAFT")?.workingDays).toBe("5.0");
    expect(before.find((row) => row.id === submitted.id)?.workingDays).toBe("5");

    await createHoliday(db, hr.actor, { date: "2027-01-06", nameTh: "วันหยุดพิเศษ" });

    const rows = (await listMyLeave(db, member.actor, TODAY)).requests;
    expect(rows.find((row) => row.status === "DRAFT")?.workingDays).toBe("4.0");
    expect(rows.find((row) => row.id === submitted.id)?.workingDays).toBe("5");
  });

  it("the leave form counts the new holiday straight away", async () => {
    const leave = { leaveTypeId: vacation.id, startDate: "2027-01-04", endDate: "2027-01-08" };
    expect((await previewLeave(db, member.actor, leave)).workingDays).toBe("5.0");
    await createHoliday(db, hr.actor, { date: "2027-01-06", nameTh: "วันหยุดพิเศษ" });
    expect((await previewLeave(db, member.actor, leave)).workingDays).toBe("4.0");
  });

  it("the audit log names the leave type and the holiday, even after they are deleted", async () => {
    const spare = await makeLeaveType({ code: "SPARE", nameTh: "ลาสำรอง" });
    await deleteLeaveType(db, hr.actor, spare.id);
    await setLeaveTypeActive(db, hr.actor, vacation.id, false);
    const { id } = await createHoliday(db, hr.actor, { date: "2027-01-06", nameTh: "วันหยุดพิเศษ" });
    await deleteHoliday(db, hr.actor, id);
    const { entries } = await listAuditLog(db, hr.actor, {});
    expect(entries.map((entry) => [entry.action, entry.subject])).toEqual(
      expect.arrayContaining([
        ["leaveType.delete", { kind: "label", text: "ลาสำรอง" }],
        ["leaveType.deactivate", { kind: "label", text: "ลาพักร้อน" }],
        ["holiday.create", { kind: "holiday", name: "วันหยุดพิเศษ", date: day("2027-01-06") }],
        ["holiday.delete", { kind: "holiday", name: "วันหยุดพิเศษ", date: day("2027-01-06") }],
      ]),
    );
  });

  it("an audit failure rolls the holiday back", async () => {
    const ghost: Actor = { ...hr.actor, userId: "no-such-user" };
    await expect(createHoliday(db, ghost, { date: "2027-01-06", nameTh: "วันหยุด" })).rejects.toThrow();
    expect(await db.holiday.count()).toBe(0);
  });

  it("a holiday and a leave over that day, saved at the same time: never both", async () => {
    const results = await Promise.allSettled([
      createHoliday(db, hr.actor, { date: "2027-01-06", nameTh: "วันหยุด" }),
      submitLeave(db, member.actor, { leaveTypeId: vacation.id, startDate: "2027-01-04", endDate: "2027-01-08", reason: "พักผ่อน" }),
    ]);
    const [holiday, leave] = results;
    expect(leave.status).toBe("fulfilled");
    const row = await db.leaveRequest.findFirstOrThrow({ where: { employeeId: member.employee.id } });
    if (holiday.status === "fulfilled") {
      // The holiday went first: the leave was counted without it.
      expect(row.workingDays.toString()).toBe("4");
    } else {
      expect((holiday.reason as ValidationError).fieldErrors.date).toBe(HOLIDAY_HAS_LEAVE);
      expect(row.workingDays.toString()).toBe("5");
    }
  });
});
