/**
 * Leave services (docs/TEST_PLAN.md §4 "ใบลา", permission table rows for leave, and the M3 BACKLOG items).
 * Business today is fixed to the demo day, Tue 15 Dec 2569.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { ForbiddenError } from "@/server/auth/errors";
import { NotFoundError, ValidationError } from "@/server/services/errors";
import {
  ATTACHMENT_TYPES,
  CANCEL_TOO_LATE,
  LEAVE_LOCKED,
  approveLeave,
  attachmentResponse,
  cancelLeave,
  getDraft,
  getLeaveAttachment,
  listApprovalQueue,
  listMyLeave,
  previewLeave,
  rejectLeave,
  saveLeaveDraft,
  submitLeave,
} from "@/server/services/leave";
import { db, setupTestDb } from "./db";
import { day, makeEmployee, makeLeave, makeLeaveType, makeLockedRun } from "./factories";

setupTestDb();

const TODAY = day("2026-12-15");

const PDF = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
/** A Windows executable ("MZ" header) renamed to look like a PDF. */
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00]);

const form = (leaveTypeId: string, startDate: string, endDate = startDate, extra: Record<string, string> = {}) => ({
  leaveTypeId,
  startDate,
  endDate,
  reason: "พักผ่อน",
  ...extra,
});

async function fieldErrors(work: Promise<unknown>): Promise<Record<string, string>> {
  const error = await work.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ValidationError);
  return (error as ValidationError).fieldErrors;
}

let manager: Awaited<ReturnType<typeof makeEmployee>>;
let member: Awaited<ReturnType<typeof makeEmployee>>;
let otherManager: Awaited<ReturnType<typeof makeEmployee>>;
let hr: Awaited<ReturnType<typeof makeEmployee>>;
let vacation: Awaited<ReturnType<typeof makeLeaveType>>;

beforeEach(async () => {
  hr = await makeEmployee({ role: "HR" });
  manager = await makeEmployee({ role: "MANAGER" });
  otherManager = await makeEmployee({ role: "MANAGER" });
  member = await makeEmployee({ managerId: manager.employee.id });
  vacation = await makeLeaveType({ code: "VACATION", nameTh: "ลาพักร้อน", daysPerYear: 6 });
});

const auditFor = (entityId: string) =>
  db.auditLog.findMany({ where: { entity: "LeaveRequest", entityId }, orderBy: { at: "asc" } });

describe("submit", () => {
  it("creates a PENDING request, holds the days at once, and writes the audit row", async () => {
    const { id } = await submitLeave(db, member.actor, form(vacation.id, "2026-12-21", "2026-12-22"));
    const row = await db.leaveRequest.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe("PENDING");
    expect(row.workingDays.toString()).toBe("2");

    const { balances } = await listMyLeave(db, member.actor, TODAY);
    expect(balances.find((b) => b.leaveTypeId === vacation.id)).toMatchObject({ remaining: "4.0", used: "2.0" });

    const audit = await auditFor(id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "leave.submit", actorId: member.user.id, before: null });
    expect(audit[0]!.after).toMatchObject({ status: "PENDING", startDate: "2026-12-21", workingDays: "2.0" });
  });

  it("stores half days as one decimal", async () => {
    const { id } = await submitLeave(
      db,
      member.actor,
      form(vacation.id, "2026-12-15", "2026-12-17", { startHalf: "AFTERNOON", endHalf: "MORNING" }),
    );
    expect((await db.leaveRequest.findUniqueOrThrow({ where: { id } })).workingDays.toString()).toBe("2");
    const half = await submitLeave(db, member.actor, form(vacation.id, "2026-12-18", "2026-12-18", { startHalf: "MORNING" }));
    expect((await db.leaveRequest.findUniqueOrThrow({ where: { id: half.id } })).workingDays.toString()).toBe("0.5");
  });

  it("skips company holidays", async () => {
    await db.holiday.create({ data: { date: day("2026-12-31"), nameTh: "วันสิ้นปี" } });
    const { id } = await submitLeave(db, member.actor, form(vacation.id, "2026-12-28", "2026-12-31"));
    expect((await db.leaveRequest.findUniqueOrThrow({ where: { id } })).workingDays.toString()).toBe("3");
  });

  it("refuses a weekend-only request and an end before the start", async () => {
    expect(await fieldErrors(submitLeave(db, member.actor, form(vacation.id, "2026-12-19", "2026-12-20")))).toEqual({
      startDate: "ช่วงที่เลือกไม่มีวันทำงาน",
    });
    expect(await fieldErrors(submitLeave(db, member.actor, form(vacation.id, "2026-12-22", "2026-12-21")))).toHaveProperty(
      "endDate",
    );
  });

  it("refuses more than the balance (entitlement − approved − pending)", async () => {
    await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "APPROVED", startDate: "2026-03-02", endDate: "2026-03-04", workingDays: "3" });
    await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "PENDING", startDate: "2026-12-16", endDate: "2026-12-16", workingDays: "1" });
    const errors = await fieldErrors(submitLeave(db, member.actor, form(vacation.id, "2026-12-21", "2026-12-23")));
    expect(errors).toEqual({ leaveTypeId: "ยอดลาพักร้อนปี 2569 คงเหลือ 2 วัน แต่ใบลานี้ใช้ 3 วัน" });
    expect(await db.leaveRequest.count({ where: { employeeId: member.employee.id } })).toBe(2);
  });

  it("does not count REJECTED or CANCELLED leave against the balance", async () => {
    for (const status of ["REJECTED", "CANCELLED"] as const) {
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status, startDate: "2026-03-02", endDate: "2026-03-06", workingDays: "5" });
    }
    await expect(submitLeave(db, member.actor, form(vacation.id, "2026-12-21", "2026-12-25"))).resolves.toBeTruthy();
  });

  it("lets unpaid leave go over any balance", async () => {
    const unpaid = await makeLeaveType({ code: "UNPAID", daysPerYear: 0, paid: false });
    await expect(submitLeave(db, member.actor, form(unpaid.id, "2026-12-21", "2026-12-25"))).resolves.toBeTruthy();
  });

  it("charges a leave over New Year to each year", async () => {
    await submitLeave(db, member.actor, form(vacation.id, "2026-12-29", "2027-01-05")); // 3 in 2569, 3 in 2570
    const in2027 = await fieldErrors(submitLeave(db, member.actor, form(vacation.id, "2027-01-11", "2027-01-14")));
    expect(in2027.leaveTypeId).toBe("ยอดลาพักร้อนปี 2570 คงเหลือ 3 วัน แต่ใบลานี้ใช้ 4 วัน");
  });

  describe("overlap with my own leave", () => {
    it.each(["PENDING", "APPROVED"] as const)("refuses a range overlapping a %s request", async (status) => {
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status, startDate: "2026-12-21", endDate: "2026-12-22" });
      const errors = await fieldErrors(submitLeave(db, member.actor, form(vacation.id, "2026-12-22", "2026-12-23")));
      expect(errors.startDate).toBe("ช่วงวันที่ซ้อนกับใบลาที่ยื่นไว้แล้ว (21 ธ.ค. 2569 – 22 ธ.ค. 2569)");
    });

    it.each(["REJECTED", "CANCELLED", "DRAFT"] as const)("allows overlapping a %s request", async (status) => {
      await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status, startDate: "2026-12-21", endDate: "2026-12-22" });
      await expect(submitLeave(db, member.actor, form(vacation.id, "2026-12-22", "2026-12-23"))).resolves.toBeTruthy();
    });

    it("allows an afternoon off on a day whose morning is already off", async () => {
      await submitLeave(db, member.actor, form(vacation.id, "2026-12-21", "2026-12-21", { startHalf: "MORNING" }));
      await expect(
        submitLeave(db, member.actor, form(vacation.id, "2026-12-21", "2026-12-21", { startHalf: "AFTERNOON" })),
      ).resolves.toBeTruthy();
    });

    it("ignores other people's leave", async () => {
      await makeLeave(manager.employee.id, { leaveTypeId: vacation.id, startDate: "2026-12-21", endDate: "2026-12-22" });
      await expect(submitLeave(db, member.actor, form(vacation.id, "2026-12-21", "2026-12-22"))).resolves.toBeTruthy();
    });
  });

  describe("eligibility by service (vacation after 12 months)", () => {
    let newcomer: Actor;
    let eligibleVacation: Awaited<ReturnType<typeof makeLeaveType>>;
    beforeEach(async () => {
      newcomer = (await makeEmployee({ startDate: "2025-12-22", managerId: manager.employee.id })).actor;
      eligibleVacation = await makeLeaveType({ nameTh: "ลาพักร้อน", minServiceMonths: 12 });
    });

    it("refuses the day before the first anniversary, with the date in Buddhist Era", async () => {
      expect(await fieldErrors(submitLeave(db, newcomer, form(eligibleVacation.id, "2026-12-21")))).toEqual({
        startDate: "มีสิทธิ์ลาพักร้อนตั้งแต่ 22 ธ.ค. 2569",
      });
    });

    it("allows the anniversary itself", async () => {
      await expect(submitLeave(db, newcomer, form(eligibleVacation.id, "2026-12-22"))).resolves.toBeTruthy();
    });

    it("refuses a leave that straddles the anniversary", async () => {
      expect(await fieldErrors(submitLeave(db, newcomer, form(eligibleVacation.id, "2026-12-21", "2026-12-23")))).toHaveProperty(
        "startDate",
      );
    });

    it("shows the eligibility date instead of a balance until then", async () => {
      const { balances } = await listMyLeave(db, newcomer, TODAY);
      expect(balances.find((b) => b.leaveTypeId === eligibleVacation.id)?.eligibleFrom).toEqual(day("2026-12-22"));
      expect(balances.find((b) => b.leaveTypeId === vacation.id)?.eligibleFrom).toBeNull();
      const later = await listMyLeave(db, newcomer, day("2026-12-22"));
      expect(later.balances.find((b) => b.leaveTypeId === eligibleVacation.id)?.eligibleFrom).toBeNull();
    });
  });

  it("refuses leave before the employee started", async () => {
    const newcomer = await makeEmployee({ startDate: "2026-12-14" });
    expect(await fieldErrors(submitLeave(db, newcomer.actor, form(vacation.id, "2026-12-11")))).toHaveProperty("startDate");
  });

  it("refuses a user with no employee record", async () => {
    const orphan: Actor = { ...hr.actor, employeeId: null };
    await expect(submitLeave(db, orphan, form(vacation.id, "2026-12-21"))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("of two submits at once that together exceed the balance, only one succeeds", async () => {
    const results = await Promise.allSettled([
      submitLeave(db, member.actor, form(vacation.id, "2026-12-21", "2026-12-24")), // 4
      submitLeave(db, member.actor, form(vacation.id, "2026-12-28", "2026-12-31")), // 4
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.leaveRequest.count({ where: { employeeId: member.employee.id } })).toBe(1);
  });
});

describe("attachments", () => {
  let sick: Awaited<ReturnType<typeof makeLeaveType>>;
  beforeEach(async () => {
    sick = await makeLeaveType({ code: "SICK", nameTh: "ลาป่วย", daysPerYear: 30, requiresAttachmentAfterDays: 3 });
  });

  it("sick leave of 3 days or more needs a file", async () => {
    expect(await fieldErrors(submitLeave(db, member.actor, form(sick.id, "2026-12-14", "2026-12-16")))).toEqual({
      attachment: "กรุณาแนบไฟล์ประกอบ",
    });
    await expect(submitLeave(db, member.actor, form(sick.id, "2026-12-14", "2026-12-15"))).resolves.toBeTruthy();
  });

  it("reports a missing reason and a missing required file together", async () => {
    const empty = { ...form(sick.id, "2026-12-14", "2026-12-16"), reason: "" };
    const errors = await fieldErrors(submitLeave(db, member.actor, empty));
    expect(Object.keys(errors).sort()).toEqual(["attachment", "reason"]);
    expect(errors.attachment).toBe("กรุณาแนบไฟล์ประกอบ");
  });

  it("does not ask for a file the leave does not need, or one that is already given", async () => {
    const short = { ...form(sick.id, "2026-12-14", "2026-12-15"), reason: "" };
    expect(Object.keys(await fieldErrors(submitLeave(db, member.actor, short)))).toEqual(["reason"]);
    const withFile = { ...form(sick.id, "2026-12-14", "2026-12-16"), reason: "" };
    expect(Object.keys(await fieldErrors(submitLeave(db, member.actor, withFile, { fileName: "a.pdf", bytes: PDF })))).toEqual(["reason"]);
  });

  it("a draft that already has a file is not asked for one again", async () => {
    const { id } = await saveLeaveDraft(db, member.actor, form(sick.id, "2026-12-14", "2026-12-16"), { fileName: "a.pdf", bytes: PDF });
    const blank = { ...form(sick.id, "2026-12-14", "2026-12-16"), reason: "" };
    expect(Object.keys(await fieldErrors(submitLeave(db, member.actor, blank, null, id)))).toEqual(["reason"]);
  });

  it("saving a draft never asks for the file", async () => {
    const blank = { ...form(sick.id, "2026-12-14", "2026-12-16"), reason: "" };
    expect(Object.keys(await fieldErrors(saveLeaveDraft(db, member.actor, blank)))).toEqual(["reason"]);
  });

  it("accepts a real PDF and keeps it with the request", async () => {
    const { id } = await submitLeave(db, member.actor, form(sick.id, "2026-12-14", "2026-12-16"), {
      fileName: "ใบรับรองแพทย์.pdf",
      bytes: PDF,
    });
    const file = await db.leaveAttachment.findUniqueOrThrow({ where: { leaveRequestId: id } });
    expect(file).toMatchObject({ fileName: "ใบรับรองแพทย์.pdf", mimeType: "application/pdf", sizeBytes: PDF.byteLength });
  });

  it("decides the type from the bytes: an .exe renamed to .pdf is refused and nothing is saved", async () => {
    const errors = await fieldErrors(
      submitLeave(db, member.actor, form(sick.id, "2026-12-14", "2026-12-16"), { fileName: "medical.pdf", bytes: EXE }),
    );
    expect(errors).toEqual({ attachment: ATTACHMENT_TYPES });
    expect(await db.leaveRequest.count()).toBe(0);
    expect(await db.leaveAttachment.count()).toBe(0);
  });

  it("refuses HTML dressed up as an image, an empty file and a file over 5 MB", async () => {
    const html = new TextEncoder().encode("<html><script>alert(1)</script>");
    expect((await fieldErrors(saveLeaveDraft(db, member.actor, form(sick.id, "2026-12-14"), { fileName: "x.png", bytes: html }))).attachment).toBe(
      ATTACHMENT_TYPES,
    );
    expect(
      (await fieldErrors(saveLeaveDraft(db, member.actor, form(sick.id, "2026-12-14"), { fileName: "x.pdf", bytes: new Uint8Array() }))).attachment,
    ).toBeTruthy();
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set(PDF);
    expect((await fieldErrors(saveLeaveDraft(db, member.actor, form(sick.id, "2026-12-14"), { fileName: "x.pdf", bytes: big }))).attachment).toBe(
      "ไฟล์ใหญ่เกิน 5 MB",
    );
  });

  it("names the stored file by its real type and drops any path", async () => {
    const { id } = await saveLeaveDraft(db, member.actor, form(sick.id, "2026-12-14"), {
      fileName: "../../etc/scan.exe",
      bytes: PDF,
    });
    expect((await db.leaveAttachment.findUniqueOrThrow({ where: { leaveRequestId: id } })).fileName).toBe("scan.pdf");
  });

  it("the download is forced to save, never shown inline, with nosniff", async () => {
    const { id } = await submitLeave(db, member.actor, form(sick.id, "2026-12-14", "2026-12-16"), {
      fileName: "ใบรับรองแพทย์.pdf",
      bytes: PDF,
    });
    const response = attachmentResponse(await getLeaveAttachment(db, manager.actor, id));
    expect(response.headers.get("Content-Disposition")).toMatch(/^attachment; filename="/);
    expect(response.headers.get("Content-Disposition")).toContain(`filename*=UTF-8''${encodeURIComponent("ใบรับรองแพทย์.pdf")}`);
    expect(response.headers.get("Content-Disposition")).not.toMatch(/inline/);
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PDF);
  });

  it("only the requester, their direct manager and HR may download it", async () => {
    const { id } = await submitLeave(db, member.actor, form(sick.id, "2026-12-14", "2026-12-16"), { fileName: "a.pdf", bytes: PDF });
    const colleague = await makeEmployee({ managerId: manager.employee.id });
    for (const actor of [member.actor, manager.actor, hr.actor]) {
      await expect(getLeaveAttachment(db, actor, id)).resolves.toMatchObject({ mimeType: "application/pdf" });
    }
    for (const actor of [otherManager.actor, colleague.actor]) {
      await expect(getLeaveAttachment(db, actor, id)).rejects.toBeInstanceOf(ForbiddenError);
    }
  });
});

describe("drafts", () => {
  it("a draft holds no days and is not checked for balance or overlap until submitted", async () => {
    const { id } = await saveLeaveDraft(db, member.actor, form(vacation.id, "2026-12-14", "2026-12-25")); // 10 days
    expect((await db.leaveRequest.findUniqueOrThrow({ where: { id } })).status).toBe("DRAFT");
    const { balances } = await listMyLeave(db, member.actor, TODAY);
    expect(balances.find((b) => b.leaveTypeId === vacation.id)?.remaining).toBe("6.0");

    expect((await fieldErrors(submitLeave(db, member.actor, form(vacation.id, "2026-12-14", "2026-12-25"), null, id))).leaveTypeId).toMatch(
      /คงเหลือ 6 วัน/,
    );
  });

  it("can be edited, then submitted; each step is audited", async () => {
    const { id } = await saveLeaveDraft(db, member.actor, form(vacation.id, "2026-12-21"));
    await saveLeaveDraft(db, member.actor, form(vacation.id, "2026-12-21", "2026-12-22"), null, id);
    expect(await getDraft(db, member.actor, id)).toMatchObject({ endDate: "2026-12-22" });
    await submitLeave(db, member.actor, form(vacation.id, "2026-12-21", "2026-12-22"), null, id);
    expect((await db.leaveRequest.findUniqueOrThrow({ where: { id } })).status).toBe("PENDING");
    expect((await auditFor(id)).map((a) => a.action)).toEqual(["leave.draft_create", "leave.draft_update", "leave.submit"]);
  });

  it("a submitted request can no longer be edited", async () => {
    const { id } = await submitLeave(db, member.actor, form(vacation.id, "2026-12-21"));
    expect(await fieldErrors(saveLeaveDraft(db, member.actor, form(vacation.id, "2026-12-22"), null, id))).toEqual({
      form: 'ใบลานี้อยู่ในสถานะ "รออนุมัติ" จึงทำรายการนี้ไม่ได้',
    });
    await expect(getDraft(db, member.actor, id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("only the owner can edit or open a draft", async () => {
    const { id } = await saveLeaveDraft(db, member.actor, form(vacation.id, "2026-12-21"));
    await expect(saveLeaveDraft(db, hr.actor, form(vacation.id, "2026-12-22"), null, id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getDraft(db, hr.actor, id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("keeps an attachment from the draft when submitting without a new file", async () => {
    const sick = await makeLeaveType({ nameTh: "ลาป่วย", daysPerYear: 30, requiresAttachmentAfterDays: 3 });
    const { id } = await saveLeaveDraft(db, member.actor, form(sick.id, "2026-12-14", "2026-12-16"), { fileName: "a.pdf", bytes: PDF });
    await expect(submitLeave(db, member.actor, form(sick.id, "2026-12-14", "2026-12-16"), null, id)).resolves.toBeTruthy();
  });
});

describe("cancel", () => {
  it.each(["PENDING", "APPROVED"] as const)("the requester cancels a %s request before it starts", async (status) => {
    const leave = await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status, startDate: "2026-12-16" });
    await cancelLeave(db, member.actor, leave.id, TODAY);
    expect((await db.leaveRequest.findUniqueOrThrow({ where: { id: leave.id } })).status).toBe("CANCELLED");
    expect(await auditFor(leave.id)).toMatchObject([{ action: "leave.cancel", before: { status }, after: { status: "CANCELLED" } }]);
  });

  it("frees the held days", async () => {
    const { id } = await submitLeave(db, member.actor, form(vacation.id, "2026-12-21", "2026-12-25"));
    await cancelLeave(db, member.actor, id, TODAY);
    const { balances } = await listMyLeave(db, member.actor, TODAY);
    expect(balances.find((b) => b.leaveTypeId === vacation.id)?.remaining).toBe("6.0");
  });

  it.each(["2026-12-15", "2026-12-14"])("refuses once the leave has started (starts %s)", async (start) => {
    const leave = await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "APPROVED", startDate: start });
    expect(await fieldErrors(cancelLeave(db, member.actor, leave.id, TODAY))).toEqual({ form: CANCEL_TOO_LATE });
  });

  it("a draft can be withdrawn even if its dates have passed", async () => {
    const leave = await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "DRAFT", startDate: "2026-12-01" });
    await expect(cancelLeave(db, member.actor, leave.id, TODAY)).resolves.toBeUndefined();
  });

  it.each(["REJECTED", "CANCELLED"] as const)("refuses a %s request", async (status) => {
    const leave = await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status });
    expect(await fieldErrors(cancelLeave(db, member.actor, leave.id, TODAY))).toHaveProperty("form");
  });

  it("nobody else may cancel it, not even HR or the manager", async () => {
    const leave = await makeLeave(member.employee.id, { leaveTypeId: vacation.id });
    for (const actor of [manager.actor, hr.actor, otherManager.actor]) {
      await expect(cancelLeave(db, actor, leave.id, TODAY)).rejects.toBeInstanceOf(ForbiddenError);
    }
  });
});

describe("approve and reject", () => {
  it("approve → APPROVED with approver, decision time and audit", async () => {
    const leave = await makeLeave(member.employee.id, { leaveTypeId: vacation.id });
    await approveLeave(db, manager.actor, leave.id);
    const row = await db.leaveRequest.findUniqueOrThrow({ where: { id: leave.id } });
    expect(row).toMatchObject({ status: "APPROVED", approverId: manager.user.id });
    expect(row.decidedAt).toBeInstanceOf(Date);
    expect(await auditFor(leave.id)).toMatchObject([
      { action: "leave.approve", actorId: manager.user.id, before: { status: "PENDING" }, after: { status: "APPROVED" } },
    ]);
  });

  it("reject needs a reason; without one nothing is saved", async () => {
    const leave = await makeLeave(member.employee.id, { leaveTypeId: vacation.id });
    for (const input of [{}, { note: "" }, { note: "   " }]) {
      expect(await fieldErrors(rejectLeave(db, manager.actor, leave.id, input))).toEqual({ note: "กรุณากรอกเหตุผลที่ไม่อนุมัติ" });
    }
    expect((await db.leaveRequest.findUniqueOrThrow({ where: { id: leave.id } })).status).toBe("PENDING");
    expect(await auditFor(leave.id)).toEqual([]);
  });

  it("reject with a reason → REJECTED, reason kept and audited", async () => {
    const leave = await makeLeave(member.employee.id, { leaveTypeId: vacation.id });
    await rejectLeave(db, manager.actor, leave.id, { note: "ช่วงปิดงบสิ้นปี" });
    expect(await db.leaveRequest.findUniqueOrThrow({ where: { id: leave.id } })).toMatchObject({
      status: "REJECTED",
      decisionNote: "ช่วงปิดงบสิ้นปี",
    });
    expect(await auditFor(leave.id)).toMatchObject([{ action: "leave.reject", after: { note: "ช่วงปิดงบสิ้นปี" } }]);
  });

  it.each(["DRAFT", "APPROVED", "REJECTED", "CANCELLED"] as const)("refuses to decide a %s request", async (status) => {
    const leave = await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status });
    expect(await fieldErrors(approveLeave(db, manager.actor, leave.id))).toHaveProperty("form");
  });

  it("two approvals at the same time: exactly one succeeds", async () => {
    const leave = await makeLeave(member.employee.id, { leaveTypeId: vacation.id });
    const results = await Promise.allSettled([
      approveLeave(db, manager.actor, leave.id),
      approveLeave(db, hr.actor, leave.id),
      rejectLeave(db, manager.actor, leave.id, { note: "ไม่สะดวก" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected").every((r) => r.reason instanceof ValidationError)).toBe(true);
    expect(await auditFor(leave.id)).toHaveLength(1);
  });

  it("an unknown request is not found", async () => {
    await expect(approveLeave(db, hr.actor, "no-such-id")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("permissions (TEST_PLAN §4)", () => {
  type Column = "EMPLOYEE" | "MANAGER_OWN_TEAM" | "MANAGER_OTHER_TEAM" | "HR";
  const columns = (): Record<Column, Actor> => ({
    EMPLOYEE: member.actor,
    MANAGER_OWN_TEAM: manager.actor,
    MANAGER_OTHER_TEAM: otherManager.actor,
    HR: hr.actor,
  });

  it.each(["EMPLOYEE", "MANAGER_OWN_TEAM", "MANAGER_OTHER_TEAM", "HR"] as const)(
    "submit and cancel own leave as %s → allowed",
    async (column) => {
      const actor = columns()[column];
      const { id } = await submitLeave(db, actor, form(vacation.id, "2026-12-21"));
      await expect(cancelLeave(db, actor, id, TODAY)).resolves.toBeUndefined();
    },
  );

  it.each([
    ["EMPLOYEE", false],
    ["MANAGER_OWN_TEAM", true],
    ["MANAGER_OTHER_TEAM", false],
    ["HR", true],
  ] as const)("approve a team member's leave as %s → %s", async (column, allowed) => {
    const colleague = await makeEmployee({ managerId: manager.employee.id });
    const leave = await makeLeave(colleague.employee.id, { leaveTypeId: vacation.id });
    const actor = column === "EMPLOYEE" ? member.actor : columns()[column];
    const attempt = approveLeave(db, actor, leave.id);
    if (allowed) await expect(attempt).resolves.toBeUndefined();
    else await expect(attempt).rejects.toBeInstanceOf(ForbiddenError);
  });

  it.each(["EMPLOYEE", "MANAGER_OWN_TEAM", "MANAGER_OTHER_TEAM", "HR"] as const)(
    "approve or reject your own leave as %s → refused",
    async (column) => {
      const actor = columns()[column];
      const leave = await makeLeave(actor.employeeId!, { leaveTypeId: vacation.id });
      await expect(approveLeave(db, actor, leave.id)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(rejectLeave(db, actor, leave.id, { note: "x" })).rejects.toBeInstanceOf(ForbiddenError);
    },
  );

  it("a manager who reports to another manager cannot approve their own leave, but their manager can", async () => {
    const lead = await makeEmployee({ role: "MANAGER", managerId: manager.employee.id });
    const leave = await makeLeave(lead.employee.id, { leaveTypeId: vacation.id });
    await expect(approveLeave(db, lead.actor, leave.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(approveLeave(db, manager.actor, leave.id)).resolves.toBeUndefined();
  });

  it("approval queue: a manager sees direct reports only, HR sees all but their own, employees none", async () => {
    const outsider = await makeEmployee({ managerId: otherManager.employee.id });
    const mine = await makeLeave(member.employee.id, { leaveTypeId: vacation.id });
    const theirs = await makeLeave(outsider.employee.id, { leaveTypeId: vacation.id });
    const hrOwn = await makeLeave(hr.employee.id, { leaveTypeId: vacation.id });
    await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "DRAFT", startDate: "2026-12-28" });

    expect((await listApprovalQueue(db, manager.actor)).map((r) => r.id)).toEqual([mine.id]);
    const hrQueue = (await listApprovalQueue(db, hr.actor)).map((r) => r.id);
    expect(hrQueue.sort()).toEqual([mine.id, theirs.id].sort());
    expect(hrQueue).not.toContain(hrOwn.id);
    await expect(listApprovalQueue(db, member.actor)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("LOCKED payroll month (CLAUDE.md rule 4)", () => {
  beforeEach(async () => {
    await makeLockedRun(2026, 11);
  });

  it("cannot create leave in a locked month, nor in an earlier month that never had a run", async () => {
    for (const date of ["2026-11-30", "2026-10-15"]) {
      expect(await fieldErrors(submitLeave(db, member.actor, form(vacation.id, date)))).toEqual({ startDate: LEAVE_LOCKED });
      expect(await fieldErrors(saveLeaveDraft(db, member.actor, form(vacation.id, date)))).toEqual({ startDate: LEAVE_LOCKED });
    }
    expect(await fieldErrors(submitLeave(db, member.actor, form(vacation.id, "2026-11-30", "2026-12-01")))).toEqual({
      startDate: LEAVE_LOCKED,
    });
    await expect(submitLeave(db, member.actor, form(vacation.id, "2026-12-01"))).resolves.toBeTruthy();
  });

  it("cannot edit, cancel, approve or reject leave in a locked month", async () => {
    const draft = await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "DRAFT", startDate: "2026-11-20" });
    expect(await fieldErrors(saveLeaveDraft(db, member.actor, form(vacation.id, "2026-12-21"), null, draft.id))).toEqual({
      form: LEAVE_LOCKED,
    });
    expect(await fieldErrors(cancelLeave(db, member.actor, draft.id, TODAY))).toEqual({ form: LEAVE_LOCKED });

    const pending = await makeLeave(member.employee.id, { leaveTypeId: vacation.id, startDate: "2026-11-20" });
    expect(await fieldErrors(approveLeave(db, manager.actor, pending.id))).toEqual({ form: LEAVE_LOCKED });
    expect(await fieldErrors(rejectLeave(db, manager.actor, pending.id, { note: "x" }))).toEqual({ form: LEAVE_LOCKED });

    const approved = await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "APPROVED", startDate: "2026-11-25" });
    // Even with a "today" before it starts, a locked month stays locked.
    expect(await fieldErrors(cancelLeave(db, member.actor, approved.id, day("2026-11-01")))).toEqual({ form: LEAVE_LOCKED });

    const statuses = await db.leaveRequest.findMany({ select: { status: true }, orderBy: { startDate: "asc" } });
    expect(statuses.map((s) => s.status).sort()).toEqual(["APPROVED", "DRAFT", "PENDING"]);
  });

  it("marks locked requests in my list so the UI hides the actions", async () => {
    await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "DRAFT", startDate: "2026-11-20" });
    await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "DRAFT", startDate: "2026-12-21" });
    const { requests } = await listMyLeave(db, member.actor, TODAY);
    expect(requests.map((r) => [r.locked, r.editable, r.cancellable])).toEqual([
      [false, true, true],
      [true, false, false],
    ]);
  });
});

describe("previewLeave (live figures for /leave/new)", () => {
  it("shows working days and the balance after submitting", async () => {
    await makeLeave(member.employee.id, { leaveTypeId: vacation.id, status: "APPROVED", startDate: "2026-03-02", endDate: "2026-03-03" });
    const preview = await previewLeave(db, member.actor, form(vacation.id, "2026-12-21", "2026-12-22", { startHalf: "AFTERNOON" }));
    expect(preview).toEqual({
      workingDays: "1.5",
      years: [{ year: 2026, remaining: "4.0", after: "2.5", enough: true }],
      attachmentRequired: false,
      problem: null,
    });
  });

  it("reports the first broken rule without saving anything", async () => {
    await makeLeave(member.employee.id, { leaveTypeId: vacation.id, startDate: "2026-12-21", endDate: "2026-12-22" });
    expect((await previewLeave(db, member.actor, form(vacation.id, "2026-12-22"))).problem).toMatch(/^ช่วงวันที่ซ้อน/);
    expect((await previewLeave(db, member.actor, form(vacation.id, "2026-12-14", "2026-12-25"))).years[0]).toMatchObject({
      enough: false,
      after: "0.0",
    });
    expect((await previewLeave(db, member.actor, form(vacation.id, "2026-12-19", "2026-12-20"))).problem).toBe("ช่วงที่เลือกไม่มีวันทำงาน");
    expect(await previewLeave(db, member.actor, { leaveTypeId: vacation.id, startDate: "" })).toMatchObject({ workingDays: null });
    expect(await db.leaveRequest.count()).toBe(1);
  });

  it("excludes the draft being edited from its own overlap check", async () => {
    const { id } = await saveLeaveDraft(db, member.actor, form(vacation.id, "2026-12-21"));
    expect((await previewLeave(db, member.actor, form(vacation.id, "2026-12-21"), id)).problem).toBeNull();
  });
});
