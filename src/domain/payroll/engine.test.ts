import { describe, expect, it } from "vitest";
import { config2569 } from "./config/2569";
import { UnknownTaxYearError, getPayrollConfig } from "./config";
import { type MonthInput, calculateMonth, calculateYear, progressiveTax, ssoContribution, unpaidDeduction } from "./engine";

const baht = (amount: number) => Math.round(amount * 100);
const NO_YTD = { gross: 0, sso: 0, wht: 0 };
const month = (overrides: Partial<MonthInput> = {}): MonthInput => ({
  month: 1,
  baseSalary: baht(30_000),
  unpaidDays: 0,
  ssoEnrolled: true,
  ytd: NO_YTD,
  ...overrides,
});

describe("getPayrollConfig (SPEC A7, BACKLOG M4)", () => {
  it("returns the 2569 constants", () => {
    expect(getPayrollConfig(2569)).toBe(config2569);
  });

  it.each([2568, 2570])("throws a clear error for tax year %i instead of borrowing another year", (year) => {
    expect(() => getPayrollConfig(year)).toThrow(UnknownTaxYearError);
    expect(() => getPayrollConfig(year)).toThrow(`ปีภาษี ${year}`);
  });
});

describe("ssoContribution (TEST_PLAN §2.1, A1, A2)", () => {
  it.each([
    [0, 0, "no wage paid → no contribution"],
    [1_000, 83, "minimum base 1,650 × 5% = 82.50 → rounds up"],
    [13_500, 675, "normal"],
    [15_000, 750, "normal"],
    [16_010, 801, "800.50 → rounds up"],
    [17_500, 875, "exactly the ceiling"],
    [17_510, 875, "above the ceiling"],
    [50_000, 875, "above the ceiling"],
  ])("wage %d → %d (%s)", (wage, expected) => {
    expect(ssoContribution(config2569, baht(wage), true)).toBe(baht(expected));
  });

  it("is 0 for an employee outside section 33", () => {
    expect(ssoContribution(config2569, baht(30_000), false)).toBe(0);
  });

  it("rounds 16,009.80 (800.49) down to whole baht", () => {
    expect(ssoContribution(config2569, 1_600_980, true)).toBe(baht(800));
  });
});

describe("progressiveTax (TEST_PLAN §2.2)", () => {
  it.each([
    [-1_000, 0],
    [0, 0],
    [150_000, 0],
    [150_001, 0.05],
    [300_000, 7_500],
    [500_000, 27_500],
    [750_000, 65_000],
    [1_000_000, 115_000],
    [2_000_000, 365_000],
    [5_000_000, 1_265_000],
    [5_000_001, 1_265_000.35],
    [189_500, 1_975],
    [249_500, 4_975],
    [429_500, 20_450],
    [1_269_500, 182_375],
  ])("net income %d → tax %d", (netIncome, tax) => {
    expect(progressiveTax(config2569, baht(netIncome)).toNumber()).toBe(baht(tax));
  });

  it("keeps fractions of a satang (the reference model rounds only the monthly withholding)", () => {
    // 150,000.01 → 0.01 × 5% = 0.0005 baht = 0.05 satang.
    expect(progressiveTax(config2569, baht(150_000) + 1).toString()).toBe("0.05");
  });
});

describe("unpaidDeduction (TEST_PLAN §2.5, A3)", () => {
  it.each([
    [30_000, 2, 2_000],
    [15_000, 3, 1_500],
    [30_000, 0.5, 500],
    [30_000, 0, 0],
    [30_000, 30, 30_000],
    [30_000, 31, 30_000],
    [10_000, 1, 333.33],
    [10_000, 0.5, 166.67],
  ])("base %d, %d days → %d", (base, days, expected) => {
    expect(unpaidDeduction(config2569, baht(base), days)).toBe(baht(expected));
  });

  it("rounds once over all days, not per day (3 × 333.33 would be 999.99)", () => {
    expect(unpaidDeduction(config2569, baht(10_000), 3)).toBe(baht(1_000));
  });
});

describe("calculateMonth", () => {
  it("30,000 with 2 unpaid days → deduction 2,000, gross 28,000, sso 875", () => {
    const result = calculateMonth(config2569, month({ unpaidDays: 2 }));
    expect(result).toMatchObject({ unpaidDeduction: baht(2_000), gross: baht(28_000), sso: baht(875) });
  });

  it("15,000 with 3 unpaid days → deduction 1,500, sso 675", () => {
    const result = calculateMonth(config2569, month({ baseSalary: baht(15_000), unpaidDays: 3 }));
    expect(result).toMatchObject({ unpaidDeduction: baht(1_500), gross: baht(13_500), sso: baht(675) });
  });

  it("more than 30 unpaid days → gross 0, sso 0, wht 0, net 0 (never negative)", () => {
    const result = calculateMonth(config2569, month({ unpaidDays: 35 }));
    expect(result).toMatchObject({ gross: 0, sso: 0, wht: 0, net: 0 });
  });

  it("projects future months from the base salary, not this month's gross", () => {
    const full = calculateMonth(config2569, month());
    const withLeave = calculateMonth(config2569, month({ unpaidDays: 2 }));
    // Only this month's 2,000 is lost: the annual projection drops by far less than 12 × 2,000.
    expect(full.projectedAnnualTax).toBe(baht(1_975));
    expect(withLeave.projectedAnnualTax).toBe(baht(1_875));
  });

  it("an employee outside section 33 pays no SSO now or in the projection", () => {
    const result = calculateMonth(config2569, month({ ssoEnrolled: false }));
    expect(result.sso).toBe(0);
    // Net income 360,000 − 100,000 − 60,000 = 200,000 → tax 2,500.
    expect(result.projectedAnnualTax).toBe(baht(2_500));
  });

  it("A8: caps withholding at gross − SSO and reports the shortfall", () => {
    // 120,000 base, 29 unpaid days in January: the uncapped amount would be 12,795.31.
    const result = calculateMonth(config2569, month({ baseSalary: baht(120_000), unpaidDays: 29 }));
    expect(result).toMatchObject({ gross: baht(4_000), sso: baht(200), wht: baht(3_800), net: 0 });
    expect(result.whtShortfall).toBe(baht(12_795.31) - baht(3_800));
  });

  it("withholds nothing once the tax for the year is already covered", () => {
    const result = calculateMonth(config2569, month({ month: 12, ytd: { gross: baht(330_000), sso: baht(9_625), wht: baht(5_000) } }));
    expect(result).toMatchObject({ wht: 0, whtShortfall: 0 });
  });

  it("is deterministic", () => {
    const input = month({ month: 7, unpaidDays: 1.5, ytd: { gross: baht(180_000), sso: baht(5_250), wht: baht(987.48) } });
    expect(calculateMonth(config2569, input)).toEqual(calculateMonth(config2569, input));
  });

  describe("rejects bad input", () => {
    it.each<[string, Partial<MonthInput>]>([
      ["month 0", { month: 0 }],
      ["month 13", { month: 13 }],
      ["fractional month", { month: 1.5 }],
      ["negative salary", { baseSalary: -1 }],
      ["fractional satang", { baseSalary: 100.5 }],
      ["unsafe integer", { baseSalary: Number.MAX_SAFE_INTEGER + 1 }],
      ["negative days", { unpaidDays: -0.5 }],
      ["quarter days", { unpaidDays: 0.25 }],
      ["infinite days", { unpaidDays: Number.POSITIVE_INFINITY }],
      ["NaN days", { unpaidDays: Number.NaN }],
      ["negative ytd gross", { ytd: { gross: -1, sso: 0, wht: 0 } }],
      ["fractional ytd sso", { ytd: { gross: 0, sso: 0.5, wht: 0 } }],
      ["negative ytd wht", { ytd: { gross: 0, sso: 0, wht: -1 } }],
    ])("%s", (_, overrides) => {
      expect(() => calculateMonth(config2569, month(overrides))).toThrow(RangeError);
    });
  });
});

describe("calculateYear", () => {
  it("carries year-to-date totals from month to month", () => {
    const results = calculateYear(
      config2569,
      Array.from({ length: 12 }, () => ({ baseSalary: baht(30_000), unpaidDays: 0, ssoEnrolled: true })),
    );
    expect(results.map((r) => r.month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(results.reduce((sum, r) => sum + r.wht, 0)).toBe(baht(1_975));
  });

  it("accepts a partial year starting in January", () => {
    expect(calculateYear(config2569, [{ baseSalary: baht(30_000), unpaidDays: 0, ssoEnrolled: true }])).toHaveLength(1);
  });

  it("rejects more than 12 months", () => {
    const months = Array.from({ length: 13 }, () => ({ baseSalary: baht(30_000), unpaidDays: 0, ssoEnrolled: true }));
    expect(() => calculateYear(config2569, months)).toThrow(RangeError);
  });
});

describe("over-withholding from unpaid leave (A8: refunded through ภ.ง.ด.91, not payroll)", () => {
  const sumWht = (results: ReturnType<typeof calculateYear>) => results.reduce((sum, r) => sum + r.wht, 0);

  it("50,000 with 18 unpaid days every month withholds 4,453.33 against an annual tax of 0", () => {
    const results = calculateYear(
      config2569,
      Array.from({ length: 12 }, () => ({ baseSalary: baht(50_000), unpaidDays: 18, ssoEnrolled: true })),
    );
    expect(results.every((r) => r.gross === baht(20_000) && r.whtShortfall === 0)).toBe(true);
    expect(sumWht(results)).toBe(baht(4_453.33));
    expect(results[11]!.projectedAnnualTax).toBe(0);
  });

  it("30,000 with 29 unpaid days in November withholds 1,645.83 against an annual tax of 564.60", () => {
    const results = calculateYear(
      config2569,
      Array.from({ length: 12 }, (_, i) => ({ baseSalary: baht(30_000), unpaidDays: i === 10 ? 29 : 0, ssoEnrolled: true })),
    );
    expect(results.every((r) => r.whtShortfall === 0)).toBe(true);
    expect(sumWht(results)).toBe(baht(1_645.83));
    expect(results[11]!.projectedAnnualTax).toBe(baht(564.6));
  });
});
