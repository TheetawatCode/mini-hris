import { describe, expect, it } from "vitest";
import { minBaseSalary } from "./config";
import { config2569 } from "./config/2569";
import {
  type EmployeeMonth,
  type RunAction,
  type RunStatus,
  PayrollRuleError,
  assertRunTransition,
  calculatePayslips,
  isActiveInMonth,
  isPartMonth,
  lastDayOf,
  nextRunMonth,
  salaryOn,
  taxYearOf,
} from "./run";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const NOV = { year: 2026, month: 11 };

function expectRule(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(PayrollRuleError);
    expect((error as PayrollRuleError).code).toBe(code);
    return;
  }
  throw new Error(`expected PayrollRuleError ${code}`);
}

describe("assertRunTransition (SPEC §3.3)", () => {
  it.each<[RunStatus, RunAction, RunStatus]>([
    ["DRAFT", "calculate", "CALCULATED"],
    ["CALCULATED", "calculate", "CALCULATED"],
    ["CALCULATED", "approve", "APPROVED"],
    ["APPROVED", "lock", "LOCKED"],
  ])("%s --%s--> %s", (from, action, to) => {
    expect(assertRunTransition(from, action)).toBe(to);
  });

  it.each<[RunStatus, RunAction]>([
    ["DRAFT", "approve"],
    ["DRAFT", "lock"],
    ["CALCULATED", "lock"],
    ["APPROVED", "calculate"],
    ["APPROVED", "approve"],
    ["LOCKED", "calculate"],
    ["LOCKED", "approve"],
    ["LOCKED", "lock"],
  ])("refuses %s --%s-->", (from, action) => {
    expectRule(() => assertRunTransition(from, action), "INVALID_TRANSITION");
  });
});

describe("nextRunMonth", () => {
  const locked = (year: number, month: number) => ({ year, month, status: "LOCKED" as const });

  it("January of today's year when there are no runs", () => {
    expect(nextRunMonth([], d("2026-01-01"))).toEqual({ year: 2026, month: 1 });
  });

  it("the month after the latest LOCKED run, whatever the order given", () => {
    expect(nextRunMonth([locked(2026, 11), locked(2026, 1), locked(2026, 10)], d("2026-12-15"))).toEqual({ year: 2026, month: 12 });
  });

  it("January of the next year after a LOCKED December", () => {
    expect(nextRunMonth([locked(2026, 12)], d("2027-01-01"))).toEqual({ year: 2027, month: 1 });
  });

  it("refuses while a run is not LOCKED", () => {
    expectRule(() => nextRunMonth([locked(2026, 10), { year: 2026, month: 11, status: "APPROVED" }], d("2026-12-15")), "RUN_OPEN");
  });

  it("refuses before the 1st of that month", () => {
    expectRule(() => nextRunMonth([locked(2026, 12)], d("2026-12-31")), "MONTH_NOT_STARTED");
  });
});

describe("employment in a month (A6)", () => {
  const employee = (start: string, end: string | null = null) => ({ startDate: d(start), endDate: end ? d(end) : null });

  it.each([
    [employee("2020-01-01"), true, false, "employed all month"],
    [employee("2026-11-01"), true, false, "starts on the 1st"],
    [employee("2026-11-16"), true, true, "starts mid-month"],
    [employee("2026-11-30"), true, true, "starts on the last day"],
    [employee("2026-12-01"), false, false, "starts next month"],
    [employee("2020-01-01", "2026-11-30"), true, false, "leaves on the last day"],
    [employee("2020-01-01", "2026-11-15"), true, true, "leaves mid-month"],
    [employee("2020-01-01", "2026-11-01"), true, true, "leaves on the 1st"],
    [employee("2020-01-01", "2026-10-31"), false, false, "left last month"],
  ])("%#: active %s, part month %s (%s)", (row, active, part) => {
    expect(isActiveInMonth(row, NOV)).toBe(active);
    expect(isPartMonth(row, NOV)).toBe(part);
  });
});

describe("salaryOn", () => {
  const changes = [
    { effectiveDate: d("2021-08-02"), baseSalarySatang: 3_000_000 },
    { effectiveDate: d("2026-07-15"), baseSalarySatang: 4_000_000 },
  ];

  it("uses the change in effect on the given day (the last day of the month, SPEC §3.3)", () => {
    expect(salaryOn(changes, lastDayOf({ year: 2026, month: 6 }))).toBe(3_000_000);
    expect(salaryOn(changes, lastDayOf({ year: 2026, month: 7 }))).toBe(4_000_000);
    expect(salaryOn(changes.toReversed(), lastDayOf({ year: 2026, month: 7 }))).toBe(4_000_000);
  });

  it("null before the first change", () => {
    expect(salaryOn(changes, d("2020-01-01"))).toBeNull();
  });
});

describe("taxYearOf / minBaseSalary", () => {
  it("2026 is tax year 2569", () => {
    expect(taxYearOf(2026)).toBe(2569);
  });

  it("is the SSO minimum wage of the nearest configured year (validation only)", () => {
    expect(minBaseSalary(2569)).toBe(165_000);
    expect(minBaseSalary(2570)).toBe(165_000);
    expect(minBaseSalary(2560)).toBe(165_000);
  });
});

describe("calculatePayslips", () => {
  const row = (overrides: Partial<EmployeeMonth> = {}): EmployeeMonth => ({
    employeeId: "e1",
    code: "EMP001",
    baseSalary: 3_000_000,
    unpaidHalves: 0,
    ssoEnrolled: true,
    ytd: { gross: 0, sso: 0, wht: 0 },
    ...overrides,
  });

  it("feeds each employee to the engine; half-days become days", () => {
    const [slip] = calculatePayslips(config2569, 3, [row({ unpaidHalves: 4, ytd: { gross: 6_000_000, sso: 175_000, wht: 32_916 } })]);
    // Golden "unpaid-2-days-march-30000", March.
    expect(slip).toMatchObject({ employeeId: "e1", code: "EMP001", unpaidHalves: 4, unpaidDeduction: 200_000, gross: 2_800_000, sso: 87_500, wht: 15_458 });
    expect(slip!.ytd).toEqual({ gross: 6_000_000, sso: 175_000, wht: 32_916 });
  });

  it("refuses a negative net, naming every employee", () => {
    // Salaries below the 1,650 floor (data from before it existed): 50 and 10 baht, SSO 83.00 each.
    const rows = [row(), row({ code: "EMP101", baseSalary: 5_000 }), row({ code: "EMP102", baseSalary: 1_000 })];
    expect(() => calculatePayslips(config2569, 1, rows)).toThrow(/EMP101, EMP102 .*฿ 1,650\.00/);
    expectRule(() => calculatePayslips(config2569, 1, [row({ code: "EMP101", baseSalary: 5_000 })]), "NEGATIVE_NET");
  });
});
