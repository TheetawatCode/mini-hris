/**
 * Leave use cases (SPEC §3.2): draft → submit (PENDING holds the days) → approve / reject, and cancel.
 *
 * - Every function checks src/server/auth/policy.ts; every write records an AuditLog row in the same
 *   transaction.
 * - `today` is business today from src/server/clock.ts, passed in by the caller. Real timestamps
 *   (decidedAt, updatedAt) come from the database clock, `now()`.
 * - Leave with any day in an APPROVED or LOCKED payroll period cannot be created, edited, cancelled or decided.
 * - Writes for one employee are serialised by locking their Employee row; decisions lock the request row,
 *   so of two concurrent approvals exactly one succeeds.
 */
import { type HalfDay, type LeaveSpan, countLeave, daysToHalves, halvesToDays, validateSpan } from "@/domain/leave/days";
import { LeaveRuleError } from "@/domain/leave/errors";
import { MAX_ATTACHMENT_BYTES, sniffFileType } from "@/domain/leave/file-type";
import {
  type ExistingLeave,
  type LeaveStatus,
  assertTransition,
  attachmentRequired,
  canCancel,
  checkBalance,
  checkEligibility,
  eligibleFrom,
  findOverlap,
  formatThaiDate,
  isInLockedPeriod,
  lockedThrough,
  remainingHalves,
} from "@/domain/leave/rules";
import type { Actor } from "@/server/auth/actor";
import {
  assertAllowed,
  canDecideLeave,
  canManageOwnLeave,
  canViewLeave,
} from "@/server/auth/policy";
import { Prisma, type PrismaClient } from "@/server/db/generated/client";
import { fieldErrorsOf, parseInput } from "./employee-schema";
import { NotFoundError, ValidationError } from "./errors";
import { approveSchema, leaveFormSchema, rejectSchema } from "./leave-schema";
import { LEAVE_TYPE_FIELDS } from "./leave-type-fields";
import { lockHolidaysShared } from "./locks";

type Tx = Prisma.TransactionClient;
type Db = PrismaClient | Tx;

export const LEAVE_LOCKED = "เดือนนี้ปิดรอบเงินเดือนแล้ว ใบลาในช่วงนี้เปลี่ยนแปลงไม่ได้";
export const CANCEL_TOO_LATE = "ยกเลิกได้เฉพาะก่อนวันเริ่มลา";
export const ATTACHMENT_TYPES = "รองรับเฉพาะไฟล์ PDF, JPG หรือ PNG";
export const TYPE_INACTIVE = "ประเภทการลานี้ปิดใช้งานแล้ว กรุณาเลือกประเภทอื่น";

/** A file from the form. The name is only for display; the type is decided from `bytes`. */
export type AttachmentUpload = { fileName: string; bytes: Uint8Array };

const iso = (date: Date) => date.toISOString().slice(0, 10);

const spanOf = (row: { startDate: Date; endDate: Date; startHalf: HalfDay | null; endHalf: HalfDay | null }): LeaveSpan => ({
  start: row.startDate,
  end: row.endDate,
  startHalf: row.startHalf,
  endHalf: row.endHalf,
});

/** Domain rule errors become field errors on the form. */
function rule<T>(fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    if (error instanceof LeaveRuleError) {
      throw new ValidationError({ [error.field === "status" ? "form" : error.field]: error.message });
    }
    throw error;
  }
}

async function loadHolidays(db: Db): Promise<Set<string>> {
  const rows = await db.holiday.findMany({ select: { date: true } });
  return new Set(rows.map((row) => iso(row.date)));
}

/** The last day of the latest APPROVED or LOCKED payroll month, or null. */
async function loadLockedThrough(db: Db): Promise<Date | null> {
  const run = await db.payrollRun.findFirst({
    where: { status: { in: ["APPROVED", "LOCKED"] } },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    select: { year: true, month: true },
  });
  return lockedThrough(run);
}

/**
 * Refuses when any day of `span` is in an APPROVED or LOCKED payroll period (SPEC §3.2, §3.3).
 * FOR SHARE on every run from the leave's first month on, whatever its status: a run being approved or
 * locked right now waits for this transaction, or this one waits for it (same as salary changes).
 */
async function assertPayrollOpen(tx: Tx, span: LeaveSpan, field: string) {
  const year = span.start.getUTCFullYear();
  const month = span.start.getUTCMonth() + 1;
  const runs = await tx.$queryRaw<{ year: number; month: number; status: string }[]>`
    SELECT "year", "month", "status"::text AS "status" FROM "PayrollRun"
    WHERE ("year", "month") >= (${year}::int, ${month}::int)
    ORDER BY "year" DESC, "month" DESC
    FOR SHARE`;
  const closed = runs.find((run) => run.status === "APPROVED" || run.status === "LOCKED") ?? null;
  if (isInLockedPeriod(span, lockedThrough(closed))) throw new ValidationError({ [field]: LEAVE_LOCKED });
}

/** Locks the request row so concurrent decisions and cancellations queue up behind each other. */
async function lockRequest(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT "id" FROM "LeaveRequest" WHERE "id" = ${id} FOR UPDATE`;
  const row = await tx.leaveRequest.findUnique({
    where: { id },
    include: { employee: { select: { managerId: true } }, attachment: { select: { fileName: true } } },
  });
  if (!row) throw new NotFoundError("ไม่พบใบลา");
  return row;
}

type LeaveRow = {
  leaveTypeId: string;
  startDate: Date;
  endDate: Date;
  startHalf: HalfDay | null;
  endHalf: HalfDay | null;
  workingDays: Prisma.Decimal | string;
  reason: string;
  status: LeaveStatus;
};

const snapshot = (row: LeaveRow, attachment: string | null) => ({
  leaveTypeId: row.leaveTypeId,
  startDate: iso(row.startDate),
  endDate: iso(row.endDate),
  startHalf: row.startHalf,
  endHalf: row.endHalf,
  workingDays: halvesToDays(daysToHalves(row.workingDays.toString())),
  reason: row.reason,
  status: row.status,
  attachment,
});

function audit(
  tx: Tx,
  actor: Actor,
  action: string,
  leaveId: string,
  before: Prisma.InputJsonValue | null,
  after: Prisma.InputJsonValue,
) {
  return tx.auditLog.create({
    data: {
      actorId: actor.userId,
      action,
      entity: "LeaveRequest",
      entityId: leaveId,
      before: before ?? Prisma.DbNull,
      after,
    },
  });
}

/** Strips any path and control characters; keeps the sniffed extension so the download opens right. */
function safeFileName(name: string, extension: string): string {
  const base = (name.split(/[\\/]/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f"]/g, "")
    .trim()
    .slice(0, 150);
  const stem = base.replace(/\.[^.]*$/, "") || "attachment";
  return `${stem}.${extension}`;
}

/** Checks an upload from its bytes. A renamed .exe is refused whatever its name or browser MIME type. */
export function checkUpload(upload: AttachmentUpload) {
  if (upload.bytes.byteLength === 0) throw new ValidationError({ attachment: "ไฟล์ว่างเปล่า กรุณาเลือกไฟล์ใหม่" });
  if (upload.bytes.byteLength > MAX_ATTACHMENT_BYTES) {
    throw new ValidationError({ attachment: "ไฟล์ใหญ่เกิน 5 MB" });
  }
  const type = sniffFileType(upload.bytes);
  if (!type) throw new ValidationError({ attachment: ATTACHMENT_TYPES });
  return {
    fileName: safeFileName(upload.fileName, type.extension),
    mimeType: type.mime,
    sizeBytes: upload.bytes.byteLength,
    data: new Uint8Array(upload.bytes),
  };
}

const toExisting = (row: { id: string; status: LeaveStatus } & Parameters<typeof spanOf>[0]): ExistingLeave => ({
  id: row.id,
  status: row.status,
  span: spanOf(row),
});

/** Leave of one employee that holds days, for balance and overlap checks. */
async function heldLeave(db: Db, employeeId: string, excludeId?: string) {
  const rows = await db.leaveRequest.findMany({
    where: { employeeId, status: { in: ["PENDING", "APPROVED"] }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true, status: true, leaveTypeId: true, startDate: true, endDate: true, startHalf: true, endHalf: true },
  });
  return rows;
}

type Intent = "draft" | "submit";

export const ATTACHMENT_MISSING = "กรุณาแนบไฟล์ประกอบ";

/**
 * True when this leave needs a file (type threshold reached, judged like the live preview) and none
 * is uploaded or already on the draft. Used only to report it beside other field errors; the
 * authoritative check stays in writeLeave.
 */
async function attachmentMissing(db: PrismaClient, actor: Actor, input: unknown, upload: AttachmentUpload | null, id: string | null) {
  if (upload) return false;
  if (!(await previewLeave(db, actor, input, id)).attachmentRequired) return false;
  return !id || (await db.leaveAttachment.findUnique({ where: { leaveRequestId: id }, select: { id: true } })) === null;
}

/**
 * Creates (no `id`) or edits a DRAFT (`id`), either keeping it as a draft or submitting it.
 * Drafts hold no days, so balance, overlap, eligibility and attachment are checked on submit only.
 */
async function writeLeave(
  db: PrismaClient,
  actor: Actor,
  input: unknown,
  upload: AttachmentUpload | null,
  intent: Intent,
  id: string | null,
) {
  const employeeId = actor.employeeId;
  assertAllowed(employeeId !== null && canManageOwnLeave(actor, employeeId), "บัญชีนี้ไม่มีข้อมูลพนักงาน จึงยื่นใบลาไม่ได้");
  const parsed = leaveFormSchema.safeParse(input);
  if (!parsed.success) {
    // Every field at once: a form that is missing its reason and a required file says both.
    const fieldErrors = fieldErrorsOf(parsed.error);
    if (intent === "submit" && (await attachmentMissing(db, actor, input, upload, id))) {
      fieldErrors.attachment = ATTACHMENT_MISSING;
    }
    throw new ValidationError(fieldErrors);
  }
  const form = parsed.data;
  const file = upload ? checkUpload(upload) : null;
  const span: LeaveSpan = { start: form.startDate, end: form.endDate, startHalf: form.startHalf, endHalf: form.endHalf };

  return db.$transaction(async (tx) => {
    // A holiday being added or removed right now is waited for, so the day count below is current.
    await lockHolidaysShared(tx);
    // One writer per employee at a time: two submits cannot both pass the balance check.
    await tx.$queryRaw`SELECT "id" FROM "Employee" WHERE "id" = ${employeeId} FOR UPDATE`;

    let existing: Awaited<ReturnType<typeof lockRequest>> | null = null;
    if (id) {
      existing = await lockRequest(tx, id);
      assertAllowed(canManageOwnLeave(actor, existing.employeeId));
      rule(() => assertTransition(existing!.status, "edit"));
      await assertPayrollOpen(tx, spanOf(existing), "form");
    }

    // One query at a time: a transaction is a single connection.
    // FOR SHARE: a settings change to this type (paid, entitlement, active) waits for this request, or it for that.
    await tx.$queryRaw`SELECT "id" FROM "LeaveType" WHERE "id" = ${form.leaveTypeId} FOR SHARE`;
    const type = await tx.leaveType.findUnique({ where: { id: form.leaveTypeId }, select: LEAVE_TYPE_FIELDS });
    const employee = await tx.employee.findUniqueOrThrow({
      where: { id: employeeId },
      select: { startDate: true, endDate: true },
    });
    const holidays = await loadHolidays(tx);
    if (!type) throw new ValidationError({ leaveTypeId: "ไม่พบประเภทการลาที่เลือก" });
    if (!type.active) throw new ValidationError({ leaveTypeId: TYPE_INACTIVE });

    const count = rule(() => validateSpan(span, holidays));
    if (span.start < employee.startDate) {
      throw new ValidationError({ startDate: `วันเริ่มลาต้องไม่ก่อนวันเริ่มงาน (${formatThaiDate(employee.startDate)})` });
    }
    if (employee.endDate && span.end > employee.endDate) {
      throw new ValidationError({ endDate: "วันสิ้นสุดต้องไม่หลังวันสุดท้ายของการทำงาน" });
    }
    await assertPayrollOpen(tx, span, "startDate");

    if (intent === "submit") {
      rule(() =>
        checkEligibility({
          typeName: type.nameTh,
          minServiceMonths: type.minServiceMonths,
          employeeStart: employee.startDate,
          request: span,
        }),
      );
      const held = await heldLeave(tx, employeeId, id ?? undefined);
      const clash = findOverlap(span, held.map(toExisting), holidays);
      if (clash) {
        throw new ValidationError({
          startDate: `ช่วงวันที่ซ้อนกับใบลาที่ยื่นไว้แล้ว (${formatThaiDate(clash.span.start)} – ${formatThaiDate(clash.span.end)})`,
        });
      }
      rule(() =>
        checkBalance({
          typeName: type.nameTh,
          paid: type.paid,
          entitlementDays: type.daysPerYear,
          existing: held.filter((row) => row.leaveTypeId === type.id).map(toExisting),
          request: span,
          holidays,
        }),
      );
      const hasFile = file !== null || Boolean(existing?.attachment);
      if (attachmentRequired(type.requiresAttachmentAfterDays, count.halves) && !hasFile) {
        throw new ValidationError({ attachment: ATTACHMENT_MISSING });
      }
    }

    const data = {
      leaveTypeId: type.id,
      startDate: span.start,
      endDate: span.end,
      startHalf: span.startHalf,
      endHalf: span.endHalf,
      workingDays: halvesToDays(count.halves),
      reason: form.reason,
      status: (intent === "submit" ? "PENDING" : "DRAFT") as LeaveStatus,
    };
    const saved = existing
      ? await tx.leaveRequest.update({ where: { id: existing.id }, data, select: { id: true } })
      : await tx.leaveRequest.create({ data: { ...data, employeeId }, select: { id: true } });
    if (file) {
      await tx.leaveAttachment.upsert({
        where: { leaveRequestId: saved.id },
        create: { ...file, leaveRequestId: saved.id },
        update: file,
      });
    }

    const attachmentName = file?.fileName ?? existing?.attachment?.fileName ?? null;
    const action = intent === "submit" ? "leave.submit" : existing ? "leave.draft_update" : "leave.draft_create";
    await audit(
      tx,
      actor,
      action,
      saved.id,
      existing ? snapshot(existing, existing.attachment?.fileName ?? null) : null,
      snapshot(data, attachmentName),
    );
    return saved;
  });
}

/** New request straight to PENDING, or (with `id`) submit an edited draft. */
export function submitLeave(
  db: PrismaClient,
  actor: Actor,
  input: unknown,
  upload: AttachmentUpload | null = null,
  id: string | null = null,
) {
  return writeLeave(db, actor, input, upload, "submit", id);
}

/** Saves a new draft, or (with `id`) edits one. Drafts hold no days. */
export function saveLeaveDraft(
  db: PrismaClient,
  actor: Actor,
  input: unknown,
  upload: AttachmentUpload | null = null,
  id: string | null = null,
) {
  return writeLeave(db, actor, input, upload, "draft", id);
}

/** The requester withdraws a draft any time, or a pending/approved request before its first day. */
export async function cancelLeave(db: PrismaClient, actor: Actor, id: string, today: Date) {
  await db.$transaction(async (tx) => {
    const row = await lockRequest(tx, id);
    assertAllowed(canManageOwnLeave(actor, row.employeeId));
    rule(() => assertTransition(row.status, "cancel"));
    if (!canCancel(row.status, row.startDate, today)) throw new ValidationError({ form: CANCEL_TOO_LATE });
    await assertPayrollOpen(tx, spanOf(row), "form");
    await tx.leaveRequest.update({ where: { id }, data: { status: "CANCELLED" } });
    await audit(tx, actor, "leave.cancel", id, { status: row.status }, { status: "CANCELLED" });
  });
}

async function decide(db: PrismaClient, actor: Actor, id: string, action: "approve" | "reject", input: unknown) {
  const { note } = action === "reject" ? parseInput(rejectSchema, input) : parseInput(approveSchema, input);
  await db.$transaction(async (tx) => {
    const row = await lockRequest(tx, id);
    assertAllowed(
      canDecideLeave(actor, { employeeId: row.employeeId, requesterManagerId: row.employee.managerId }),
      "คุณไม่มีสิทธิ์พิจารณาใบลานี้",
    );
    const status = rule(() => assertTransition(row.status, action));
    await assertPayrollOpen(tx, spanOf(row), "form");
    // decidedAt/updatedAt are real time from the database clock; WHERE status keeps it single-shot.
    const changed = await tx.$executeRaw`
      UPDATE "LeaveRequest"
      SET "status" = ${status}::"LeaveStatus", "approverId" = ${actor.userId}, "decisionNote" = ${note},
          "decidedAt" = now(), "updatedAt" = now()
      WHERE "id" = ${id} AND "status" = 'PENDING'`;
    if (changed !== 1) throw new ValidationError({ form: "ใบลานี้ถูกพิจารณาไปแล้ว" });
    await audit(tx, actor, `leave.${action}`, id, { status: row.status }, { status, note });
  });
}

export function approveLeave(db: PrismaClient, actor: Actor, id: string, input: unknown = {}) {
  return decide(db, actor, id, "approve", input);
}

/** Needs a reason (`note`). */
export function rejectLeave(db: PrismaClient, actor: Actor, id: string, input: unknown) {
  return decide(db, actor, id, "reject", input);
}

// ---------------------------------------------------------------------------------------------- reads

export type BalanceRow = {
  leaveTypeId: string;
  code: string;
  nameTh: string;
  paid: boolean;
  /** Inactive types take no new requests; their balance is still shown while days are used. */
  active: boolean;
  /** Set while the employee has not yet served `minServiceMonths`: show this instead of a balance. */
  eligibleFrom: Date | null;
  entitlementDays: number;
  /** One-decimal strings ("2.5"). `remaining` is null for unpaid leave (no limit). */
  used: string;
  remaining: string | null;
};

/** Balance of each leave type in `year` for one employee: entitlement − approved − pending. */
async function balancesFor(db: Db, employeeId: string, year: number, today: Date): Promise<BalanceRow[]> {
  const [types, employee, held, holidays] = await Promise.all([
    db.leaveType.findMany({ orderBy: { code: "asc" }, select: LEAVE_TYPE_FIELDS }),
    db.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { startDate: true } }),
    heldLeave(db, employeeId),
    loadHolidays(db),
  ]);
  const order = ["VACATION", "SICK", "PERSONAL", "UNPAID"];
  types.sort((a, b) => (order.indexOf(a.code) + 1 || 99) - (order.indexOf(b.code) + 1 || 99));
  return types.map((type) => {
    const existing = held.filter((row) => row.leaveTypeId === type.id).map(toExisting);
    const left = remainingHalves({ entitlementDays: type.daysPerYear, existing, year, holidays });
    const from = eligibleFrom(employee.startDate, type.minServiceMonths);
    return {
      leaveTypeId: type.id,
      code: type.code,
      nameTh: type.nameTh,
      paid: type.paid,
      active: type.active,
      eligibleFrom: today < from ? from : null,
      entitlementDays: type.daysPerYear,
      used: halvesToDays(type.daysPerYear * 2 - left),
      remaining: type.paid ? halvesToDays(Math.max(left, 0)) : null,
    };
  });
}

/** /leave: my requests, newest first, with what I may still do to each, and my balances this year. */
export async function listMyLeave(db: PrismaClient, actor: Actor, today: Date) {
  const employeeId = actor.employeeId;
  assertAllowed(employeeId !== null && canManageOwnLeave(actor, employeeId));
  const [rows, through, balances, holidays] = await Promise.all([
    db.leaveRequest.findMany({
      where: { employeeId },
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
      include: {
        leaveType: { select: { nameTh: true } },
        approver: { select: { name: true } },
        attachment: { select: { fileName: true } },
      },
    }),
    loadLockedThrough(db),
    balancesFor(db, employeeId, today.getUTCFullYear(), today),
    loadHolidays(db),
  ]);
  const requests = rows.map((row) => {
    const locked = isInLockedPeriod(spanOf(row), through);
    return {
      id: row.id,
      typeName: row.leaveType.nameTh,
      startDate: row.startDate,
      endDate: row.endDate,
      startHalf: row.startHalf,
      endHalf: row.endHalf,
      // A draft holds no days and is recounted when saved or submitted; show today's count, so a holiday
      // added since it was saved is reflected. Submitted requests keep the count they were filed with.
      workingDays: row.status === "DRAFT" ? halvesToDays(countLeave(spanOf(row), holidays).halves) : row.workingDays.toString(),
      reason: row.reason,
      status: row.status,
      approverName: row.approver?.name ?? null,
      decisionNote: row.decisionNote,
      attachmentName: row.attachment?.fileName ?? null,
      locked,
      editable: row.status === "DRAFT" && !locked,
      cancellable: !locked && canCancel(row.status, row.startDate, today),
    };
  });
  return {
    requests,
    balances: balances.filter((row) => row.active || row.used !== "0.0"),
    /** Vacation as it is now, even when the type is switched off and unused (the dashboard says so). */
    vacation: balances.find((row) => row.code === "VACATION") ?? null,
    year: today.getUTCFullYear(),
  };
}

/** The draft to edit in /leave/new?id=…, or NotFound when it is not my draft. */
export async function getDraft(db: PrismaClient, actor: Actor, id: string) {
  const row = await db.leaveRequest.findUnique({
    where: { id },
    include: { attachment: { select: { fileName: true } } },
  });
  if (!row || !canManageOwnLeave(actor, row.employeeId) || row.status !== "DRAFT") {
    throw new NotFoundError("ไม่พบฉบับร่างนี้");
  }
  return {
    id: row.id,
    leaveTypeId: row.leaveTypeId,
    startDate: iso(row.startDate),
    endDate: iso(row.endDate),
    startHalf: row.startHalf ?? "",
    endHalf: row.endHalf ?? "",
    reason: row.reason,
    attachmentName: row.attachment?.fileName ?? null,
  };
}

/** Leave types and my balances, for the form. */
export async function getLeaveFormData(db: PrismaClient, actor: Actor, today: Date) {
  const employeeId = actor.employeeId;
  assertAllowed(employeeId !== null && canManageOwnLeave(actor, employeeId));
  const [types, balances] = await Promise.all([
    db.leaveType.findMany({ select: { id: true, requiresAttachmentAfterDays: true } }),
    balancesFor(db, employeeId, today.getUTCFullYear(), today),
  ]);
  const threshold = new Map(types.map((type) => [type.id, type.requiresAttachmentAfterDays]));
  return {
    types: balances
      .filter((row) => row.active)
      .map((row) => ({ ...row, requiresAttachmentAfterDays: threshold.get(row.leaveTypeId) ?? null })),
  };
}

export type LeavePreview = {
  /** "2.5", or null when the dates do not make a valid request yet. */
  workingDays: string | null;
  /** Balance per year the leave touches; `after` is what is left once this request is submitted. */
  years: { year: number; remaining: string; after: string; enough: boolean }[];
  attachmentRequired: boolean;
  /** The first rule this request breaks, if any (Thai, for display). */
  problem: string | null;
};

/**
 * Live figures for /leave/new: working days and the balance after submitting. Read-only; the same
 * rules run again, authoritatively, in submitLeave. `excludeId` is the draft being edited.
 */
export async function previewLeave(
  db: PrismaClient,
  actor: Actor,
  input: unknown,
  excludeId: string | null = null,
): Promise<LeavePreview> {
  const employeeId = actor.employeeId;
  assertAllowed(employeeId !== null && canManageOwnLeave(actor, employeeId));
  const empty: LeavePreview = { workingDays: null, years: [], attachmentRequired: false, problem: null };
  const parsed = leaveFormSchema.omit({ reason: true }).safeParse(input);
  if (!parsed.success) return empty;
  const form = parsed.data;
  const span: LeaveSpan = { start: form.startDate, end: form.endDate, startHalf: form.startHalf, endHalf: form.endHalf };

  const [type, employee, holidays, held] = await Promise.all([
    db.leaveType.findUnique({ where: { id: form.leaveTypeId }, select: LEAVE_TYPE_FIELDS }),
    db.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { startDate: true } }),
    loadHolidays(db),
    heldLeave(db, employeeId, excludeId ?? undefined),
  ]);
  if (!type) return empty;
  if (!type.active) return { ...empty, problem: TYPE_INACTIVE };

  let halves: number;
  try {
    halves = validateSpan(span, holidays).halves;
  } catch (error) {
    if (error instanceof LeaveRuleError) return { ...empty, problem: error.message };
    throw error;
  }
  const own = held.filter((row) => row.leaveTypeId === type.id).map(toExisting);
  const years = type.paid
    ? [...countLeave(span, holidays).byYear].map(([year, needed]) => {
        const left = remainingHalves({ entitlementDays: type.daysPerYear, existing: own, year, holidays });
        return {
          year,
          remaining: halvesToDays(Math.max(left, 0)),
          after: halvesToDays(Math.max(left - needed, 0)),
          enough: needed <= left,
        };
      })
    : [];

  let problem: string | null = null;
  try {
    checkEligibility({ typeName: type.nameTh, minServiceMonths: type.minServiceMonths, employeeStart: employee.startDate, request: span });
    const clash = findOverlap(span, held.map(toExisting), holidays);
    if (clash) {
      problem = `ช่วงวันที่ซ้อนกับใบลาที่ยื่นไว้แล้ว (${formatThaiDate(clash.span.start)} – ${formatThaiDate(clash.span.end)})`;
    } else {
      checkBalance({ typeName: type.nameTh, paid: type.paid, entitlementDays: type.daysPerYear, existing: own, request: span, holidays });
    }
  } catch (error) {
    if (!(error instanceof LeaveRuleError)) throw error;
    problem = error.message;
  }

  return {
    workingDays: halvesToDays(halves),
    years,
    attachmentRequired: attachmentRequired(type.requiresAttachmentAfterDays, halves),
    problem,
  };
}

/**
 * /leave/approvals: PENDING requests the actor may decide. HR sees everyone's, a manager their direct
 * reports'. Nobody sees their own here (approver ≠ requester).
 */
export async function listApprovalQueue(db: PrismaClient, actor: Actor) {
  assertAllowed(actor.role === "HR" || actor.role === "MANAGER");
  const scope: Prisma.LeaveRequestWhereInput =
    actor.role === "HR" ? {} : { employee: { managerId: actor.employeeId ?? "__none__" } };
  const [rows, through] = await Promise.all([
    db.leaveRequest.findMany({
      where: { status: "PENDING", ...scope, ...(actor.employeeId ? { employeeId: { not: actor.employeeId } } : {}) },
      orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
      include: {
        leaveType: { select: { nameTh: true } },
        attachment: { select: { fileName: true } },
        employee: { select: { code: true, firstNameTh: true, lastNameTh: true, managerId: true } },
      },
    }),
    loadLockedThrough(db),
  ]);
  return rows
    .filter((row) => canDecideLeave(actor, { employeeId: row.employeeId, requesterManagerId: row.employee.managerId }))
    .map((row) => ({
      id: row.id,
      employeeName: `${row.employee.firstNameTh} ${row.employee.lastNameTh}`,
      employeeCode: row.employee.code,
      typeName: row.leaveType.nameTh,
      startDate: row.startDate,
      endDate: row.endDate,
      startHalf: row.startHalf,
      endHalf: row.endHalf,
      workingDays: row.workingDays.toString(),
      reason: row.reason,
      attachmentName: row.attachment?.fileName ?? null,
      locked: isInLockedPeriod(spanOf(row), through),
    }));
}

/** The attachment of a leave request: requester, their direct manager, or HR. */
export async function getLeaveAttachment(db: PrismaClient, actor: Actor, leaveId: string) {
  const row = await db.leaveRequest.findUnique({
    where: { id: leaveId },
    select: { employeeId: true, employee: { select: { managerId: true } }, attachment: true },
  });
  if (!row) throw new NotFoundError("ไม่พบใบลา");
  assertAllowed(canViewLeave(actor, { employeeId: row.employeeId, requesterManagerId: row.employee.managerId }));
  if (!row.attachment) throw new NotFoundError("ใบลานี้ไม่มีไฟล์แนบ");
  const { fileName, mimeType, data } = row.attachment;
  return { fileName, mimeType, data };
}

/**
 * The download response for an attachment: always a download, never rendered inline, and the browser
 * may not second-guess the type (nosniff). The CSP sandbox is a last guard if it is opened anyway.
 */
export function attachmentResponse(file: { fileName: string; mimeType: string; data: Uint8Array }): Response {
  const ascii = file.fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(file.data.byteLength),
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
}
