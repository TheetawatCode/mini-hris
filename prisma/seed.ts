/**
 * Fictional demo company (docs/TEST_PLAN.md section 7). Every name, email and figure is made up:
 * no real people, ID numbers or bank accounts. Safe to run repeatedly (upserts on natural keys), but it keeps rows added since the last seed.
 * For a clean slate use pnpm db:reset-demo (prisma/reset-demo.ts).
 *
 * Salaries cover the payroll golden cases: 15,000 / 30,000 / 50,000 / 120,000,
 * a 30,000 → 40,000 raise effective 1 Jul 2569, and 2 unpaid days in Mar 2569.
 *
 * Payroll Jan–Nov 2569 is closed through the real payroll service (SPEC A7): HR EMP004 calculates,
 * HR EMP005 approves (four-eyes), then it is locked. No figure is typed in here. December has no run yet.
 */
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { firstDayOf } from "../src/domain/payroll/run";
import { loadActor } from "../src/server/auth/actor";
import { hashPassword } from "../src/server/auth/credentials";
import { DEMO_ACCOUNTS } from "../src/server/auth/demo";
import { PrismaClient } from "../src/server/db/generated/client";
import { updateEmployee, addSalaryChange } from "../src/server/services/employees";
import { approveLeave, rejectLeave, submitLeave } from "../src/server/services/leave";
import { approveRun, calculateRun, createNextRun, lockPayrollRun } from "../src/server/services/payroll";
import type { Role } from "../src/server/db/generated/enums";
import { seedPassword } from "./reset-target";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const baht = (amount: number) => amount * 100;

const DEPARTMENTS = {
  HR_ACC: "ฝ่ายบุคคลและบัญชี",
  SALES: "ฝ่ายขาย",
  TECH: "ฝ่ายเทคโนโลยี",
} as const;

type SeedPerson = {
  code: string;
  firstNameTh: string;
  lastNameTh: string;
  email: string;
  department: keyof typeof DEPARTMENTS;
  position: string;
  managerCode: string | null;
  role: Role;
  startDate: string;
  endDate?: string;
  ssoEnrolled?: boolean;
  /** [effectiveDate, monthly salary in baht] */
  salaries: [string, number][];
};

/** The two HR people of the four-eyes demo: one calculates every seeded run, the other approves it. */
export const SEED_HR = { calculator: "EMP004", approver: "EMP005" } as const;

export const PEOPLE: SeedPerson[] = [
  // Managers, one per department
  { code: "EMP001", firstNameTh: "วรรณา", lastNameTh: "ใจดีงาม", email: "wanna.j@example.com", department: "HR_ACC", position: "ผู้จัดการฝ่ายบุคคลและบัญชี", managerCode: null, role: "MANAGER", startDate: "2019-02-01", salaries: [["2019-02-01", 50_000]] },
  { code: "EMP002", firstNameTh: "ธนพล", lastNameTh: "รุ่งเรืองกิจ", email: DEMO_ACCOUNTS.MANAGER, department: "SALES", position: "ผู้จัดการฝ่ายขาย", managerCode: null, role: "MANAGER", startDate: "2018-06-01", salaries: [["2018-06-01", 120_000]] },
  { code: "EMP003", firstNameTh: "ปิยะพงษ์", lastNameTh: "แสงทองดี", email: "piyaphong.s@example.com", department: "TECH", position: "ผู้จัดการฝ่ายเทคโนโลยี", managerCode: null, role: "MANAGER", startDate: "2020-01-06", salaries: [["2020-01-06", 50_000]] },
  // HR (two accounts, so payroll four-eyes can be demonstrated)
  { code: "EMP004", firstNameTh: "สุนิสา", lastNameTh: "พรหมมณี", email: DEMO_ACCOUNTS.HR, department: "HR_ACC", position: "เจ้าหน้าที่ทรัพยากรบุคคลอาวุโส", managerCode: "EMP001", role: "HR", startDate: "2020-03-02", salaries: [["2020-03-02", 45_000]] },
  { code: "EMP005", firstNameTh: "อรุณี", lastNameTh: "คงสมบูรณ์", email: "arunee.k@example.com", department: "HR_ACC", position: "เจ้าหน้าที่ทรัพยากรบุคคล", managerCode: "EMP001", role: "HR", startDate: "2022-05-02", salaries: [["2022-05-02", 30_000]] },
  // Sales
  { code: "EMP006", firstNameTh: "ณัฐวุฒิ", lastNameTh: "บุญประเสริฐ", email: "natthawut.b@example.com", department: "SALES", position: "พนักงานขาย", managerCode: "EMP002", role: "EMPLOYEE", startDate: "2021-08-02", salaries: [["2021-08-02", 30_000], ["2026-07-01", 40_000]] },
  { code: "EMP007", firstNameTh: "พิมพ์ชนก", lastNameTh: "วงศ์สุวรรณ", email: DEMO_ACCOUNTS.EMPLOYEE, department: "SALES", position: "พนักงานขาย", managerCode: "EMP002", role: "EMPLOYEE", startDate: "2022-01-04", salaries: [["2022-01-04", 30_000]] },
  { code: "EMP008", firstNameTh: "กิตติศักดิ์", lastNameTh: "มั่นคงดี", email: "kittisak.m@example.com", department: "SALES", position: "ผู้ประสานงานขาย", managerCode: "EMP002", role: "EMPLOYEE", startDate: "2023-04-03", salaries: [["2023-04-03", 15_000]] },
  { code: "EMP009", firstNameTh: "จันทร์เพ็ญ", lastNameTh: "ทองมา", email: "chanphen.t@example.com", department: "SALES", position: "พนักงานขาย", managerCode: "EMP002", role: "EMPLOYEE", startDate: "2021-11-01", salaries: [["2021-11-01", 30_000]] },
  // Technology
  { code: "EMP010", firstNameTh: "ภาณุวัฒน์", lastNameTh: "เกียรติก้อง", email: "panuwat.k@example.com", department: "TECH", position: "นักพัฒนาซอฟต์แวร์อาวุโส", managerCode: "EMP003", role: "EMPLOYEE", startDate: "2020-09-01", salaries: [["2020-09-01", 50_000]] },
  { code: "EMP011", firstNameTh: "ศิริพร", lastNameTh: "ชัยมงคล", email: "siriporn.c@example.com", department: "TECH", position: "นักพัฒนาซอฟต์แวร์", managerCode: "EMP003", role: "EMPLOYEE", startDate: "2022-07-01", salaries: [["2022-07-01", 45_000]] },
  // Joined 22 Dec 2568: on payroll for all of 2569 (A6) but not yet eligible for vacation on the demo day
  // (eligible from 22 Dec 2569), so /leave shows the eligibility date instead of a balance.
  { code: "EMP012", firstNameTh: "อนุชา", lastNameTh: "พึ่งบุญ", email: "anucha.p@example.com", department: "TECH", position: "ผู้ทดสอบระบบ", managerCode: "EMP003", role: "EMPLOYEE", startDate: "2025-12-22", salaries: [["2025-12-22", 25_000]] },
  { code: "EMP013", firstNameTh: "ชลธิชา", lastNameTh: "นาคประเสริฐ", email: "chonticha.n@example.com", department: "TECH", position: "นักออกแบบประสบการณ์ผู้ใช้", managerCode: "EMP003", role: "EMPLOYEE", startDate: "2023-06-01", ssoEnrolled: false, salaries: [["2023-06-01", 35_000]] },
  // Accounting and admin
  { code: "EMP014", firstNameTh: "ประเสริฐ", lastNameTh: "ดวงแก้ว", email: "prasert.d@example.com", department: "HR_ACC", position: "นักบัญชี", managerCode: "EMP001", role: "EMPLOYEE", startDate: "2021-03-01", salaries: [["2021-03-01", 28_000]] },
  { code: "EMP015", firstNameTh: "รัชนี", lastNameTh: "อินทร์สุข", email: "ratchanee.i@example.com", department: "HR_ACC", position: "เจ้าหน้าที่ธุรการ", managerCode: "EMP001", role: "EMPLOYEE", startDate: "2022-10-03", endDate: "2026-09-30", salaries: [["2022-10-03", 18_000]] },
];

/** Company leave policy (A5 minimums). HR can change these in /hr/settings. */
const LEAVE_TYPES = [
  // Vacation after 12 months of service (A5); the full 6 days from that day, no pro-rating in v1.
  { code: "VACATION", nameTh: "ลาพักร้อน", daysPerYear: 6, paid: true, requiresAttachmentAfterDays: null, minServiceMonths: 12 },
  { code: "SICK", nameTh: "ลาป่วย", daysPerYear: 30, paid: true, requiresAttachmentAfterDays: 3, minServiceMonths: 0 },
  { code: "PERSONAL", nameTh: "ลากิจ", daysPerYear: 3, paid: true, requiresAttachmentAfterDays: null, minServiceMonths: 0 },
  { code: "UNPAID", nameTh: "ลาไม่รับค่าจ้าง", daysPerYear: 0, paid: false, requiresAttachmentAfterDays: null, minServiceMonths: 0 },
];

/**
 * Company holidays 2569 (2026), following the official public holiday list: 22 days, reviewed and
 * confirmed by the project owner in M7b (PR #16).
 * Lunar dates: Makha Bucha 3 Mar, Visakha Bucha 31 May (substitute Mon 1 Jun),
 * Asalha Bucha 29 Jul, Khao Phansa 30 Jul. Weekend holidays get a substitute weekday.
 *
 * Special holidays (cabinet resolutions):
 * - Fri 2 Jan 2569: added by the cabinet resolution of 12 Nov 2567.
 * - Not added: Tue 2 Jun and Fri 31 Jul 2569 (the proposal was withdrawn by the cabinet on 2 Dec 2568),
 *   and Fri 16 Oct 2569 (a day off for government offices in Bangkok only).
 * Other one-off days the cabinet adds later: HR adds them in /hr/settings.
 */
export const HOLIDAYS_2569: [string, string][] = [
  ["2026-01-01", "วันขึ้นปีใหม่"],
  ["2026-01-02", "วันหยุดพิเศษ"], // มติ ครม. 12 พ.ย. 2567
  ["2026-03-03", "วันมาฆบูชา"],
  ["2026-04-06", "วันจักรี"],
  ["2026-04-13", "วันสงกรานต์"],
  ["2026-04-14", "วันสงกรานต์"],
  ["2026-04-15", "วันสงกรานต์"],
  ["2026-05-01", "วันแรงงานแห่งชาติ"],
  ["2026-05-04", "วันฉัตรมงคล"],
  ["2026-05-31", "วันวิสาขบูชา"],
  ["2026-06-01", "ชดเชยวันวิสาขบูชา"],
  ["2026-06-03", "วันเฉลิมพระชนมพรรษาสมเด็จพระราชินี"],
  ["2026-07-28", "วันเฉลิมพระชนมพรรษาพระบาทสมเด็จพระเจ้าอยู่หัว"],
  ["2026-07-29", "วันอาสาฬหบูชา"],
  ["2026-07-30", "วันเข้าพรรษา"],
  ["2026-08-12", "วันแม่แห่งชาติ"],
  ["2026-10-13", "วันนวมินทรมหาราช"],
  ["2026-10-23", "วันปิยมหาราช"],
  ["2026-12-05", "วันพ่อแห่งชาติ"],
  ["2026-12-07", "ชดเชยวันพ่อแห่งชาติ"],
  ["2026-12-10", "วันรัฐธรรมนูญ"],
  ["2026-12-31", "วันสิ้นปี"],
];

export async function seedDatabase(db: PrismaClient, options: { password: string }): Promise<void> {
  const passwordHash = await hashPassword(options.password);

  const departmentIds = new Map<string, string>();
  for (const [key, name] of Object.entries(DEPARTMENTS)) {
    const dept = await db.department.upsert({ where: { name }, update: {}, create: { name } });
    departmentIds.set(key, dept.id);
  }

  // Managers have managerCode null and come first, so their ids exist before their reports.
  const employeeIds = new Map<string, string>();
  for (const person of PEOPLE) {
    const data = {
      firstNameTh: person.firstNameTh,
      lastNameTh: person.lastNameTh,
      email: person.email,
      departmentId: departmentIds.get(person.department)!,
      position: person.position,
      managerId: person.managerCode ? employeeIds.get(person.managerCode)! : null,
      startDate: day(person.startDate),
      endDate: person.endDate ? day(person.endDate) : null,
      ssoEnrolled: person.ssoEnrolled ?? true,
    };
    const employee = await db.employee.upsert({
      where: { code: person.code },
      update: data,
      create: { code: person.code, ...data },
    });
    employeeIds.set(person.code, employee.id);

    for (const [effective, amount] of person.salaries) {
      await db.salaryChange.upsert({
        where: { employeeId_effectiveDate: { employeeId: employee.id, effectiveDate: day(effective) } },
        update: { baseSalarySatang: baht(amount) },
        create: { employeeId: employee.id, effectiveDate: day(effective), baseSalarySatang: baht(amount) },
      });
    }

    const user = {
      name: `${person.firstNameTh} ${person.lastNameTh}`,
      role: person.role,
      passwordHash,
      employeeId: employee.id,
    };
    await db.user.upsert({ where: { email: person.email }, update: user, create: { email: person.email, ...user } });
  }

  const leaveTypeIds = new Map<string, string>();
  for (const type of LEAVE_TYPES) {
    const row = await db.leaveType.upsert({ where: { code: type.code }, update: type, create: type });
    leaveTypeIds.set(type.code, row.id);
  }

  for (const [date, nameTh] of HOLIDAYS_2569) {
    await db.holiday.upsert({ where: { date: day(date) }, update: { nameTh }, create: { date: day(date), nameTh } });
  }

  const salesManager = await db.user.findUniqueOrThrow({ where: { email: DEMO_ACCOUNTS.MANAGER } });
  const leaves = [
    // Golden case "unpaid-2-days-march-30000": Thu 12 – Fri 13 Mar 2569.
    {
      id: "seed-leave-unpaid-march",
      employeeId: employeeIds.get("EMP009")!,
      leaveTypeId: leaveTypeIds.get("UNPAID")!,
      startDate: day("2026-03-12"),
      endDate: day("2026-03-13"),
      workingDays: "2",
      reason: "ธุระส่วนตัวต่างจังหวัด",
      status: "APPROVED" as const,
      approverId: salesManager.id,
      decidedAt: new Date("2026-03-02T03:00:00.000Z"),
    },
    // Waiting in the demo manager's approval queue: Mon 21 – Tue 22 Dec 2569.
    {
      id: "seed-leave-pending-december",
      employeeId: employeeIds.get("EMP008")!,
      leaveTypeId: leaveTypeIds.get("VACATION")!,
      startDate: day("2026-12-21"),
      endDate: day("2026-12-22"),
      workingDays: "2",
      reason: "พักผ่อนกับครอบครัว",
      status: "PENDING" as const,
      approverId: null,
      decidedAt: null,
    },
  ];
  for (const { id, ...leave } of leaves) {
    await db.leaveRequest.upsert({ where: { id }, update: leave, create: { id, ...leave } });
  }

  await closePayroll(db);
  await seedActivity(db, employeeIds, departmentIds);
}

/** `actorFor` below: the actor of an employee, as sign-in would load them. */
async function actorOf(db: PrismaClient, code: string) {
  const user = await db.user.findFirstOrThrow({ where: { employee: { code } }, select: { id: true } });
  return (await loadActor(db, user.id, firstDayOf({ year: SEED_PAYROLL.year, month: 12 })))!;
}

/**
 * Sample audit trail for /hr/audit, made by the same services the app uses (leave decisions, a salary
 * change, a profile edit). Everything falls after the locked Jan–Nov period: December leave and a raise
 * from 1 Jan 2570, so December payroll and the golden figures do not move. Audit times are real time
 * (A7). Each step checks whether it already happened, so re-running the seed adds nothing.
 */
async function seedActivity(db: PrismaClient, employeeIds: Map<string, string>, departmentIds: Map<string, string>) {
  const types = new Map((await db.leaveType.findMany()).map((type) => [type.code, type.id]));
  const done = (employeeCode: string, date: string) =>
    db.leaveRequest.findFirst({ where: { employeeId: employeeIds.get(employeeCode)!, startDate: day(date) }, select: { id: true } });

  // Approved: EMP010 takes a personal day, approved by their manager EMP003.
  if (!(await done("EMP010", "2026-12-17"))) {
    const form = { leaveTypeId: types.get("PERSONAL")!, startDate: "2026-12-17", endDate: "2026-12-17", reason: "ธุระส่วนตัว" };
    const request = await submitLeave(db, await actorOf(db, "EMP010"), form);
    await approveLeave(db, await actorOf(db, "EMP003"), request.id);
  }
  // Rejected, with the reason the manager gave.
  if (!(await done("EMP011", "2026-12-18"))) {
    const form = { leaveTypeId: types.get("SICK")!, startDate: "2026-12-18", endDate: "2026-12-18", reason: "ไม่สบาย" };
    const request = await submitLeave(db, await actorOf(db, "EMP011"), form);
    await rejectLeave(db, await actorOf(db, "EMP003"), request.id, { note: "ไม่มีเอกสารประกอบ กรุณายื่นใหม่พร้อมใบรับรองแพทย์" });
  }

  const hr = await actorOf(db, SEED_HR.calculator);
  const raise = { effectiveDate: day("2027-01-01"), employeeId: employeeIds.get("EMP014")! };
  if (!(await db.salaryChange.findFirst({ where: raise, select: { id: true } }))) {
    await addSalaryChange(db, hr, raise.employeeId, { effectiveDate: "2027-01-01", baseSalary: "30,000" });
  }

  // A profile edit. The upsert above puts the original position back on every seed run, so the edit is
  // applied again silently when its audit row already exists.
  const edited = PEOPLE.find((person) => person.code === "EMP013")!;
  const position = `${edited.position}อาวุโส`;
  const logged = await db.auditLog.findFirst({ where: { action: "employee.update", entityId: employeeIds.get("EMP013")! }, select: { id: true } });
  if (logged) {
    await db.employee.update({ where: { id: employeeIds.get("EMP013")! }, data: { position } });
  } else {
    await updateEmployee(db, hr, employeeIds.get("EMP013")!, {
      code: edited.code,
      firstNameTh: edited.firstNameTh,
      lastNameTh: edited.lastNameTh,
      email: edited.email,
      departmentId: departmentIds.get(edited.department)!,
      position,
      role: edited.role,
      managerId: employeeIds.get(edited.managerCode!)!,
      startDate: edited.startDate,
      // EMP013 is not enrolled in social security, so the box stays unticked.
    }, firstDayOf({ year: SEED_PAYROLL.year, month: 12 }));
  }
}

/** Last payroll month the seed closes (Nov 2569); December is left for the demo (E5). */
export const SEED_PAYROLL = { year: 2026, lastLockedMonth: 11 } as const;

/**
 * Closes each month up to SEED_PAYROLL.lastLockedMonth with the payroll service, so every payslip comes
 * from the engine. Months already LOCKED are left alone (the DB refuses to change them anyway); a run
 * left half-way is carried on from its status.
 */
async function closePayroll(db: PrismaClient) {
  const actorFor = async (code: string) => {
    const user = await db.user.findFirstOrThrow({ where: { employee: { code } }, select: { id: true } });
    // Business "today" for loading the actor only; both HR people are employed all of 2569.
    return (await loadActor(db, user.id, firstDayOf({ year: SEED_PAYROLL.year, month: 12 })))!;
  };
  const calculator = await actorFor(SEED_HR.calculator);
  const approver = await actorFor(SEED_HR.approver);

  for (let month = 1; month <= SEED_PAYROLL.lastLockedMonth; month++) {
    const ym = { year: SEED_PAYROLL.year, month };
    let run = await db.payrollRun.findUnique({ where: { year_month: ym } });
    if (run?.status === "LOCKED") continue;
    run ??= await createNextRun(db, calculator, firstDayOf(ym));
    if (run.status === "DRAFT" || run.status === "CALCULATED") run = await calculateRun(db, calculator, run.id);
    if (run.status === "CALCULATED") run = await approveRun(db, approver, run.id);
    await lockPayrollRun(db, approver, run.id);
  }
}

/** Shared by `pnpm db:seed` and `pnpm db:reset-demo`: reads .env, connects, runs `task`. */
export async function runSeedCli(task: typeof seedDatabase, done: string) {
  try {
    process.loadEnvFile();
  } catch {
    // no .env file; CI sets variables directly
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");

  const password = seedPassword(process.env, () => randomBytes(12).toString("base64url"), console.log);

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    await task(db, { password });
    console.log(`${done} ${PEOPLE.length} fictional employees.`);
  } finally {
    await db.$disconnect();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await runSeedCli(seedDatabase, "Seeded");
}
