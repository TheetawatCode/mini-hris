import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { config2569 } from "./config/2569";
import { type MonthResult, type YearMonthInput, calculateYear } from "./engine";

// docs/TEST_PLAN.md §2.4. Salaries 0–1,000,000 baht, unpaid leave in half days up to 31 days.

const salary = fc.integer({ min: 0, max: 100_000_000 });
const unpaidDays = fc.integer({ min: 0, max: 62 }).map((halves) => halves / 2);
const anyMonth = fc.record<YearMonthInput>({ baseSalary: salary, unpaidDays, ssoEnrolled: fc.boolean() });
const anyYear = fc.array(anyMonth, { minLength: 12, maxLength: 12 });

/** No unpaid leave, base salary never decreasing, one enrolment status for the year. */
const fullPayYear = fc
  .tuple(fc.array(salary, { minLength: 12, maxLength: 12 }), fc.boolean())
  .map(([salaries, ssoEnrolled]) =>
    salaries.toSorted((a, b) => a - b).map((baseSalary): YearMonthInput => ({ baseSalary, unpaidDays: 0, ssoEnrolled })),
  );

const sumWht = (results: MonthResult[]) => results.reduce((sum, r) => sum + r.wht, 0);
const annualTax = (results: MonthResult[]) => results[11]!.projectedAnnualTax;

describe("payroll properties (TEST_PLAN §2.4)", () => {
  it("wht ≤ max(0, gross − sso), wht ≥ 0 and net = gross − sso − wht in every month", () => {
    fc.assert(
      fc.property(anyYear, (months) => {
        for (const r of calculateYear(config2569, months)) {
          expect(r.wht).toBeGreaterThanOrEqual(0);
          expect(r.wht).toBeLessThanOrEqual(Math.max(0, r.gross - r.sso));
          expect(r.net).toBe(r.gross - r.sso - r.wht);
          expect(r.whtShortfall).toBeGreaterThanOrEqual(0);
        }
      }),
    );
  });

  it("net ≥ 0 when gross = 0 or gross ≥ 1,650", () => {
    fc.assert(
      fc.property(anyYear, (months) => {
        for (const r of calculateYear(config2569, months)) {
          if (r.gross === 0 || r.gross >= config2569.sso.minWage) expect(r.net).toBeGreaterThanOrEqual(0);
        }
      }),
    );
  });

  it("Σwht = annualTax with no unpaid leave, a base salary that never decreases and no capped month", () => {
    fc.assert(
      fc.property(fullPayYear, (months) => {
        const results = calculateYear(config2569, months);
        fc.pre(results.every((r) => r.whtShortfall === 0));
        expect(sumWht(results)).toBe(annualTax(results));
      }),
    );
  });

  it("Σwht ≥ annualTax whenever December is not capped", () => {
    fc.assert(
      fc.property(anyYear, (months) => {
        const results = calculateYear(config2569, months);
        fc.pre(results[11]!.whtShortfall === 0);
        expect(sumWht(results)).toBeGreaterThanOrEqual(annualTax(results));
      }),
    );
  });

  it("a higher salary never lowers the annual tax", () => {
    fc.assert(
      fc.property(salary, salary, fc.boolean(), (a, b, ssoEnrolled) => {
        const [low, high] = a <= b ? [a, b] : [b, a];
        const year = (baseSalary: number) =>
          calculateYear(config2569, Array.from({ length: 12 }, () => ({ baseSalary, unpaidDays: 0, ssoEnrolled })));
        expect(annualTax(year(high))).toBeGreaterThanOrEqual(annualTax(year(low)));
      }),
    );
  });

  it("every amount is a whole number of satang", () => {
    fc.assert(
      fc.property(anyYear, (months) => {
        for (const r of calculateYear(config2569, months)) {
          for (const value of [r.unpaidDeduction, r.gross, r.sso, r.wht, r.whtShortfall, r.net, r.projectedAnnualTax]) {
            expect(Number.isSafeInteger(value)).toBe(true);
          }
        }
      }),
    );
  });

  it("is deterministic", () => {
    fc.assert(
      fc.property(anyYear, (months) => {
        expect(calculateYear(config2569, months)).toEqual(calculateYear(config2569, months));
      }),
    );
  });
});
