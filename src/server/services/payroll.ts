/**
 * Payroll run use cases (SPEC §3.3): create the next month → calculate (repeatable) → approve (four-eyes)
 * → lock. Payslips come only from the engine via calculatePayslips (src/domain/payroll); nothing here
 * computes money beyond summing stored payslips.
 *
 * - Every function checks src/server/auth/policy.ts; every status change writes an AuditLog row in the
 *   same transaction.
 * - The run row is locked FOR UPDATE by each transition, so transitions of one run queue up. Leave and
 *   salary writes hold FOR SHARE on the runs of their months (leave.ts, employees.ts), so a run cannot be
 *   approved or locked halfway through one of them.
 * - `today` is business today from src/server/clock.ts, passed in by the caller.
 */
import { daysToHalves, halvesInMonth, halvesToDays, isoDay } from "@/domain/leave/days";
import { getPayrollConfig, UnknownTaxYearError } from "@/domain/payroll/config";
import {
  type PayslipResult,
  type RunStatus,
  type YearMonth,
  PayrollRuleError,
  assertRunTransition,
  calculatePayslips,
  firstDayOf,
  isActiveInMonth,
  isPartMonth,
  lastDayOf,
  nextRunMonth,
  salaryOn,
  taxYearOf,
} from "@/domain/payroll/run";
import { formatThaiDate } from "@/domain/leave/rules";
import { formatBaht } from "@/domain/money";
import type { Actor } from "@/server/auth/actor";
import {
  assertAllowed,
  canApprovePayroll,
  canCalculatePayroll,
  canLockPayroll,
  canViewPayslip,
} from "@/server/auth/policy";
import { Prisma, type PayrollRun, type PrismaClient } from "@/server/db/generated/client";
import { NotFoundError, ValidationError } from "./errors";

type Tx = Prisma.TransactionClient;
type Db = PrismaClient | Tx;

export const RUN_NOT_FOUND = "ไม่พบรอบเงินเดือน";
export const PAYSLIP_NOT_FOUND = "ไม่พบสลิปเงินเดือน";
export const FOUR_EYES = "ผู้อนุมัติต้องไม่ใช่ผู้คำนวณรอบนี้ ให้ HR อีกคนเป็นผู้อนุมัติ";
export const RUN_STALE = "ข้อมูลเงินเดือนหรือวันลาเปลี่ยนหลังการคำนวณ กรุณาคำนวณใหม่ก่อนอนุมัติ";
export const RUN_EXISTS = "มีรอบเงินเดือนของเดือนนี้แล้ว";

/** Domain rule errors become a message on the page. */
function rule<T>(fn: () => T): T {
  try {
    return fn();
  } catch (error) {
    if (error instanceof PayrollRuleError || error instanceof UnknownTaxYearError) {
      throw new ValidationError({ form: error.message });
    }
    throw error;
  }
}

function audit(tx: Tx, actor: Actor, action: string, runId: string, before: Prisma.InputJsonValue | null, after: Prisma.InputJsonValue) {
  return tx.auditLog.create({
    data: { actorId: actor.userId, action, entity: "PayrollRun", entityId: runId, before: before ?? Prisma.DbNull, after },
  });
}

/** Locks the run row; transitions of the same run wait for each other. */
async function lockRun(tx: Tx, id: string) {
  const [run] = await tx.$queryRaw<PayrollRun[]>`SELECT * FROM "PayrollRun" WHERE "id" = ${id} FOR UPDATE`;
  if (!run) throw new NotFoundError(RUN_NOT_FOUND);
  return run;
}

/**
 * Prisma gives an interactive transaction 5 s by default. Before M7b a calculate did one upsert per
 * payslip and passed that over a remote database (P2028 on the Neon demo from a GitHub runner). It now
 * takes a fixed dozen statements whatever the head count (writePayslips), about 3 s at a 230 ms round
 * trip; 20 s leaves room for a cold Neon compute, and stays well inside the pages' maxDuration (60 s).
 */
export const PAYROLL_TRANSACTION = { timeout: 20_000, maxWait: 10_000 } as const;

const label = (ym: YearMonth) => `${ym.year}-${String(ym.month).padStart(2, "0")}`;

// ---------------------------------------------------------------------------------------------------
// Calculation inputs
// ---------------------------------------------------------------------------------------------------

/** Employees on payroll in the month (any day employed, A6) with what the engine needs. */
async function loadEmployees(tx: Tx, ym: YearMonth) {
  const first = firstDayOf(ym);
  const last = lastDayOf(ym);
  const rows = await tx.employee.findMany({
    where: { startDate: { lte: last }, OR: [{ endDate: null }, { endDate: { gte: first } }] },
    select: {
      id: true,
      code: true,
      firstNameTh: true,
      lastNameTh: true,
      startDate: true,
      endDate: true,
      ssoEnrolled: true,
      salaryChanges: { where: { effectiveDate: { lte: last } }, select: { effectiveDate: true, baseSalarySatang: true } },
    },
    orderBy: { code: "asc" },
  });
  return rows.filter((row) => isActiveInMonth(row, ym));
}

/** Unpaid leave of `status` overlapping the month, as half-days in that month per employee. */
async function unpaidHalvesByEmployee(tx: Db, ym: YearMonth, status: "APPROVED" | "PENDING") {
  const [leaves, holidayRows] = await Promise.all([
    tx.leaveRequest.findMany({
      where: { status, leaveType: { paid: false }, startDate: { lte: lastDayOf(ym) }, endDate: { gte: firstDayOf(ym) } },
      select: { employeeId: true, startDate: true, endDate: true, startHalf: true, endHalf: true },
    }),
    // Only the month's holidays matter: halvesInMonth counts the days of the month alone.
    tx.holiday.findMany({ where: { date: { gte: firstDayOf(ym), lte: lastDayOf(ym) } }, select: { date: true } }),
  ]);
  const holidays = new Set(holidayRows.map((row) => isoDay(row.date)));
  const halves = new Map<string, number>();
  for (const leave of leaves) {
    const span = { start: leave.startDate, end: leave.endDate, startHalf: leave.startHalf, endHalf: leave.endHalf };
    const count = halvesInMonth(span, holidays, ym.year, ym.month);
    if (count > 0) halves.set(leave.employeeId, (halves.get(leave.employeeId) ?? 0) + count);
  }
  return halves;
}

/** Sums of the payslips of months 1 … m − 1 of the same year, LOCKED runs only (SPEC §3.3). */
async function yearToDate(tx: Tx, ym: YearMonth) {
  const sums = await tx.payslip.groupBy({
    by: ["employeeId"],
    where: { run: { year: ym.year, month: { lt: ym.month }, status: "LOCKED" } },
    _sum: { grossSatang: true, ssoSatang: true, whtSatang: true },
  });
  return new Map(
    sums.map((row) => [row.employeeId, { gross: row._sum.grossSatang ?? 0, sso: row._sum.ssoSatang ?? 0, wht: row._sum.whtSatang ?? 0 }]),
  );
}

/** Every payslip of the month as the engine computes it from the current data. */
async function computePayslips(tx: Tx, ym: YearMonth): Promise<PayslipResult[]> {
  const config = rule(() => getPayrollConfig(taxYearOf(ym.year)));
  const [employees, unpaid, ytd] = await Promise.all([loadEmployees(tx, ym), unpaidHalvesByEmployee(tx, ym, "APPROVED"), yearToDate(tx, ym)]);
  const inputs = employees.map((employee) => {
    const baseSalary = salaryOn(employee.salaryChanges, lastDayOf(ym));
    // createEmployee always records a salary from the start date, so this is a data error.
    if (baseSalary === null) throw new ValidationError({ form: `ไม่มีเงินเดือนฐานของ ${employee.code} ในเดือนนี้` });
    return {
      employeeId: employee.id,
      code: employee.code,
      baseSalary,
      unpaidHalves: unpaid.get(employee.id) ?? 0,
      ssoEnrolled: employee.ssoEnrolled,
      ytd: ytd.get(employee.id) ?? { gross: 0, sso: 0, wht: 0 },
    };
  });
  return rule(() => calculatePayslips(config, ym.month, inputs));
}

const columns = (slip: PayslipResult) => ({
  baseSalarySatang: slip.baseSalary,
  unpaidDays: halvesToDays(slip.unpaidHalves),
  unpaidDeductionSatang: slip.unpaidDeduction,
  grossSatang: slip.gross,
  ssoSatang: slip.sso,
  whtSatang: slip.wht,
  whtShortfallSatang: slip.whtShortfall,
  netSatang: slip.net,
  ytdGrossSatang: slip.ytd.gross,
  ytdSsoSatang: slip.ytd.sso,
  ytdWhtSatang: slip.ytd.wht,
});

type Columns = ReturnType<typeof columns>;
const COLUMN_KEYS = [
  "baseSalarySatang",
  "unpaidDays",
  "unpaidDeductionSatang",
  "grossSatang",
  "ssoSatang",
  "whtSatang",
  "whtShortfallSatang",
  "netSatang",
  "ytdGrossSatang",
  "ytdSsoSatang",
  "ytdWhtSatang",
] as const satisfies readonly (keyof Columns)[];

/**
 * Stores the run's payslips in three statements whatever the head count (M7b; one upsert per payslip
 * made a remote calculate pass Prisma's transaction timeout). Existing rows are updated in place, so a
 * recalculation keeps payslip ids; people no longer on the month's payroll lose theirs.
 */
async function writePayslips(tx: Tx, runId: string, slips: PayslipResult[]) {
  const rows = slips.map((slip) => ({ employeeId: slip.employeeId, ...columns(slip) }));
  const ids = rows.map((row) => row.employeeId);
  await tx.payslip.deleteMany({ where: { runId, employeeId: { notIn: ids } } });

  const int = (key: Exclude<keyof Columns, "unpaidDays">) => rows.map((row) => row[key]);
  const updated = await tx.$queryRaw<{ employeeId: string }[]>`
    UPDATE "Payslip" AS p SET
      "baseSalarySatang" = v.base, "unpaidDays" = v.days, "unpaidDeductionSatang" = v.deduction,
      "grossSatang" = v.gross, "ssoSatang" = v.sso, "whtSatang" = v.wht, "whtShortfallSatang" = v.shortfall,
      "netSatang" = v.net, "ytdGrossSatang" = v.ytd_gross, "ytdSsoSatang" = v.ytd_sso, "ytdWhtSatang" = v.ytd_wht
    FROM unnest(
      ${ids}::text[], ${int("baseSalarySatang")}::int[], ${rows.map((row) => row.unpaidDays)}::numeric[],
      ${int("unpaidDeductionSatang")}::int[], ${int("grossSatang")}::int[], ${int("ssoSatang")}::int[],
      ${int("whtSatang")}::int[], ${int("whtShortfallSatang")}::int[], ${int("netSatang")}::int[],
      ${int("ytdGrossSatang")}::int[], ${int("ytdSsoSatang")}::int[], ${int("ytdWhtSatang")}::int[]
    ) AS v(employee_id, base, days, deduction, gross, sso, wht, shortfall, net, ytd_gross, ytd_sso, ytd_wht)
    WHERE p."runId" = ${runId} AND p."employeeId" = v.employee_id
    RETURNING p."employeeId"`;

  const done = new Set(updated.map((row) => row.employeeId));
  const fresh = rows.filter((row) => !done.has(row.employeeId));
  if (fresh.length) await tx.payslip.createMany({ data: fresh.map((row) => ({ runId, ...row })) });
}

/** One payslip's employee and figures as text, to tell whether stored payslips still match the data. */
const fingerprint = (row: Columns & { employeeId: string }) =>
  [row.employeeId, ...COLUMN_KEYS.map((key) => String(row[key]))].join("|");

// ---------------------------------------------------------------------------------------------------
// Transitions
// ---------------------------------------------------------------------------------------------------

/** Creates the DRAFT run of the next month (SPEC §3.3: in order, no gaps, from the 1st of the month). */
export async function createNextRun(db: PrismaClient, actor: Actor, today: Date) {
  assertAllowed(canCalculatePayroll(actor));
  try {
    return await db.$transaction(async (tx) => {
      const runs = await tx.payrollRun.findMany({ select: { year: true, month: true, status: true } });
      const next = rule(() => nextRunMonth(runs, today));
      const run = await tx.payrollRun.create({ data: next });
      await audit(tx, actor, "payroll.create", run.id, null, { period: label(next), status: run.status });
      return run;
    });
  } catch (error) {
    // Two HR users pressing "create" at once: the unique (year, month) index lets one through.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ValidationError({ form: RUN_EXISTS });
    }
    throw error;
  }
}

/**
 * (Re)builds every payslip of the run from current data. Idempotent: same data, same payslips, same
 * rows (upsert on run + employee); payslips of people no longer on the month's payroll are removed.
 */
export async function calculateRun(db: PrismaClient, actor: Actor, runId: string) {
  assertAllowed(canCalculatePayroll(actor));
  return db.$transaction(async (tx) => {
    const run = await lockRun(tx, runId);
    const status = rule(() => assertRunTransition(run.status, "calculate"));
    const slips = await computePayslips(tx, run);

    await writePayslips(tx, runId, slips);
    // Timestamps are real time from the database clock (SPEC A7), as in leave.ts.
    await tx.$executeRaw`
      UPDATE "PayrollRun" SET "status" = ${status}::"PayrollStatus", "calculatedById" = ${actor.userId},
        "calculatedAt" = now(), "updatedAt" = now()
      WHERE "id" = ${runId}`;
    const updated = await tx.payrollRun.findUniqueOrThrow({ where: { id: runId } });
    await audit(tx, actor, "payroll.calculate", runId, { status: run.status, calculatedById: run.calculatedById }, {
      status,
      payslips: slips.length,
      grossSatang: slips.reduce((sum, slip) => sum + slip.gross, 0),
      netSatang: slips.reduce((sum, slip) => sum + slip.net, 0),
    });
    return updated;
  }, PAYROLL_TRANSACTION);
}

/**
 * Approves a CALCULATED run. Four-eyes: never by the person who last calculated it. Refuses when the
 * data changed since that calculation, so what is approved (and later locked) matches the data.
 */
export async function approveRun(db: PrismaClient, actor: Actor, runId: string) {
  assertAllowed(canCalculatePayroll(actor)); // HR only; the four-eyes check needs the run, below.
  return db.$transaction(async (tx) => {
    const run = await lockRun(tx, runId);
    const status = rule(() => assertRunTransition(run.status, "approve"));
    assertAllowed(canApprovePayroll(actor, run), FOUR_EYES);

    const stored = await tx.payslip.findMany({ where: { runId } });
    const fresh = await computePayslips(tx, run);
    const now = fresh.map((slip) => fingerprint({ employeeId: slip.employeeId, ...columns(slip) }));
    const then = stored.map((row) => fingerprint({ ...row, unpaidDays: halvesToDays(daysToHalves(row.unpaidDays.toString())) }));
    if (now.toSorted().join("\n") !== then.toSorted().join("\n")) throw new ValidationError({ form: RUN_STALE });

    await tx.$executeRaw`
      UPDATE "PayrollRun" SET "status" = ${status}::"PayrollStatus", "approvedById" = ${actor.userId},
        "approvedAt" = now(), "updatedAt" = now()
      WHERE "id" = ${runId}`;
    const updated = await tx.payrollRun.findUniqueOrThrow({ where: { id: runId } });
    await audit(tx, actor, "payroll.approve", runId, { status: run.status }, { status, approvedById: actor.userId });
    return updated;
  }, PAYROLL_TRANSACTION);
}

/** Locks an APPROVED run. From here the run and its payslips never change (service + DB trigger). */
export async function lockPayrollRun(db: PrismaClient, actor: Actor, runId: string) {
  assertAllowed(canLockPayroll(actor));
  return db.$transaction(async (tx) => {
    const run = await lockRun(tx, runId);
    const status = rule(() => assertRunTransition(run.status, "lock"));
    await tx.$executeRaw`
      UPDATE "PayrollRun" SET "status" = ${status}::"PayrollStatus", "lockedAt" = now(), "updatedAt" = now()
      WHERE "id" = ${runId}`;
    const updated = await tx.payrollRun.findUniqueOrThrow({ where: { id: runId } });
    await audit(tx, actor, "payroll.lock", runId, { status: run.status }, { status });
    return updated;
  }, PAYROLL_TRANSACTION);
}

// ---------------------------------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------------------------------

const fullName = (employee: { firstNameTh: string; lastNameTh: string }) => `${employee.firstNameTh} ${employee.lastNameTh}`;

/** All runs, newest first, with head count and totals, and whether the next month can be created now. */
export async function listRuns(db: PrismaClient, actor: Actor, today: Date) {
  assertAllowed(canCalculatePayroll(actor));
  const runs = await db.payrollRun.findMany({ orderBy: [{ year: "desc" }, { month: "desc" }] });
  const totals = await db.payslip.groupBy({ by: ["runId"], _count: { _all: true }, _sum: { grossSatang: true, netSatang: true } });
  const byRun = new Map(totals.map((row) => [row.runId, row]));

  let next: { period: YearMonth | null; blocked: string | null };
  try {
    next = { period: nextRunMonth(runs, today), blocked: null };
  } catch (error) {
    if (!(error instanceof PayrollRuleError)) throw error;
    next = { period: null, blocked: error.message };
  }

  return {
    runs: runs.map((run) => ({
      id: run.id,
      year: run.year,
      month: run.month,
      status: run.status,
      headcount: byRun.get(run.id)?._count._all ?? 0,
      grossSatang: byRun.get(run.id)?._sum.grossSatang ?? 0,
      netSatang: byRun.get(run.id)?._sum.netSatang ?? 0,
    })),
    next,
  };
}

export type RunWarning = {
  kind: "WHT_CAPPED" | "PENDING_UNPAID" | "PART_MONTH";
  message: string;
  people: { code: string; name: string; detail: string }[];
};

/** Things HR should look at before approving (SPEC §3.3). They inform; they never block. */
async function runWarnings(db: PrismaClient, ym: YearMonth, slips: { whtShortfallSatang: number; employee: { id: string; code: string; firstNameTh: string; lastNameTh: string; startDate: Date; endDate: Date | null } }[]) {
  const warnings: RunWarning[] = [];
  const person = (employee: { code: string; firstNameTh: string; lastNameTh: string }, detail: string) => ({
    code: employee.code,
    name: fullName(employee),
    detail,
  });

  const capped = slips.filter((slip) => slip.whtShortfallSatang > 0);
  if (capped.length) {
    warnings.push({
      kind: "WHT_CAPPED",
      message: "ภาษีหัก ณ ที่จ่ายถูกจำกัดไม่ให้เกินเงินที่เหลือจ่าย ส่วนที่หักไม่ได้จะหักในเดือนถัดไป",
      people: capped.map((slip) => person(slip.employee, `หักไม่ได้ ${formatBaht(slip.whtShortfallSatang)}`)),
    });
  }

  const pending = await unpaidHalvesByEmployee(db, ym, "PENDING");
  if (pending.size) {
    const employees = await db.employee.findMany({ where: { id: { in: [...pending.keys()] } }, orderBy: { code: "asc" } });
    warnings.push({
      kind: "PENDING_UNPAID",
      message: "มีใบลาไม่รับค่าจ้างในเดือนนี้ที่ยังรออนุมัติ ยังไม่ถูกนับในการคำนวณ",
      people: employees.map((employee) => person(employee, `${halvesToDays(pending.get(employee.id)!)} วัน`)),
    });
  }

  const part = slips.filter((slip) => isPartMonth(slip.employee, ym));
  if (part.length) {
    warnings.push({
      kind: "PART_MONTH",
      message: "เข้างาน/พ้นสภาพกลางเดือน ระบบยังไม่คิดตามสัดส่วน",
      people: part.map(({ employee }) => {
        const started = employee.startDate >= firstDayOf(ym);
        return person(employee, started ? `เริ่มงาน ${formatThaiDate(employee.startDate)}` : `ทำงานวันสุดท้าย ${formatThaiDate(employee.endDate!)}`);
      }),
    });
  }
  return warnings;
}

/** One run: every payslip, totals, warnings and which buttons the actor may use. */
export async function getRunDetail(db: PrismaClient, actor: Actor, runId: string) {
  assertAllowed(canCalculatePayroll(actor));
  const run = await db.payrollRun.findUnique({
    where: { id: runId },
    include: { calculatedBy: { select: { name: true } }, approvedBy: { select: { name: true } } },
  });
  if (!run) throw new NotFoundError(RUN_NOT_FOUND);

  const slips = await db.payslip.findMany({
    where: { runId },
    include: {
      employee: {
        select: { id: true, code: true, firstNameTh: true, lastNameTh: true, startDate: true, endDate: true, department: { select: { name: true } } },
      },
    },
    orderBy: { employee: { code: "asc" } },
  });

  const sum = (key: "baseSalarySatang" | "unpaidDeductionSatang" | "grossSatang" | "ssoSatang" | "whtSatang" | "netSatang") =>
    slips.reduce((total, slip) => total + slip[key], 0);
  const warnings = run.status === "DRAFT" || run.status === "LOCKED" ? [] : await runWarnings(db, run, slips);

  const status: RunStatus = run.status;
  const fourEyesBlocked = status === "CALCULATED" && !canApprovePayroll(actor, run);
  return {
    run: {
      id: run.id,
      year: run.year,
      month: run.month,
      status,
      calculatedBy: run.calculatedBy?.name ?? null,
      calculatedAt: run.calculatedAt,
      approvedBy: run.approvedBy?.name ?? null,
      approvedAt: run.approvedAt,
      lockedAt: run.lockedAt,
    },
    payslips: slips.map((slip) => ({
      id: slip.id,
      code: slip.employee.code,
      name: fullName(slip.employee),
      department: slip.employee.department.name,
      baseSalarySatang: slip.baseSalarySatang,
      unpaidDays: halvesToDays(daysToHalves(slip.unpaidDays.toString())),
      unpaidDeductionSatang: slip.unpaidDeductionSatang,
      grossSatang: slip.grossSatang,
      ssoSatang: slip.ssoSatang,
      whtSatang: slip.whtSatang,
      netSatang: slip.netSatang,
    })),
    totals: {
      baseSalarySatang: sum("baseSalarySatang"),
      unpaidDeductionSatang: sum("unpaidDeductionSatang"),
      grossSatang: sum("grossSatang"),
      ssoSatang: sum("ssoSatang"),
      whtSatang: sum("whtSatang"),
      netSatang: sum("netSatang"),
    },
    warnings,
    actions: {
      calculate: status === "DRAFT" || status === "CALCULATED",
      approve: status === "CALCULATED" && !fourEyesBlocked,
      approveBlocked: fourEyesBlocked ? FOUR_EYES : null,
      lock: status === "APPROVED",
    },
  };
}

/** The actor's own payslips, from LOCKED runs only: a run still being worked on is not a payslip yet. */
export async function listMyPayslips(db: PrismaClient, actor: Actor) {
  if (!actor.employeeId) return [];
  const slips = await db.payslip.findMany({
    where: { employeeId: actor.employeeId, run: { status: "LOCKED" } },
    include: { run: { select: { year: true, month: true } } },
  });
  return slips
    .map((slip) => ({ id: slip.id, year: slip.run.year, month: slip.run.month, grossSatang: slip.grossSatang, netSatang: slip.netSatang }))
    .toSorted((a, b) => b.year - a.year || b.month - a.month);
}

/**
 * One payslip: its owner (LOCKED runs only) or HR (any run). Others get NotFound, not Forbidden,
 * so payslip ids cannot be probed. Year-to-date figures include this month.
 */
export async function getPayslip(db: PrismaClient, actor: Actor, id: string) {
  const slip = await db.payslip.findUnique({
    where: { id },
    include: {
      run: { select: { year: true, month: true, status: true } },
      employee: { select: { code: true, firstNameTh: true, lastNameTh: true, position: true, ssoEnrolled: true, department: { select: { name: true } } } },
    },
  });
  if (!slip || !canViewPayslip(actor, slip.employeeId)) throw new NotFoundError(PAYSLIP_NOT_FOUND);
  if (actor.role !== "HR" && slip.run.status !== "LOCKED") throw new NotFoundError(PAYSLIP_NOT_FOUND);

  const ym = { year: slip.run.year, month: slip.run.month };
  return {
    id: slip.id,
    period: { ...ym, first: firstDayOf(ym), last: lastDayOf(ym) },
    final: slip.run.status === "LOCKED",
    employee: {
      code: slip.employee.code,
      name: fullName(slip.employee),
      position: slip.employee.position,
      department: slip.employee.department.name,
      ssoEnrolled: slip.employee.ssoEnrolled,
    },
    baseSalarySatang: slip.baseSalarySatang,
    unpaidDays: halvesToDays(daysToHalves(slip.unpaidDays.toString())),
    unpaidDeductionSatang: slip.unpaidDeductionSatang,
    grossSatang: slip.grossSatang,
    ssoSatang: slip.ssoSatang,
    whtSatang: slip.whtSatang,
    deductionsSatang: slip.ssoSatang + slip.whtSatang,
    netSatang: slip.netSatang,
    ytd: {
      grossSatang: slip.ytdGrossSatang + slip.grossSatang,
      ssoSatang: slip.ytdSsoSatang + slip.ssoSatang,
      whtSatang: slip.ytdWhtSatang + slip.whtSatang,
    },
  };
}
