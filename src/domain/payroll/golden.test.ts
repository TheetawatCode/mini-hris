import { describe, expect, it } from "vitest";
import golden from "../../../docs/payroll-golden.json";
import { parseBaht } from "../money";
import { config2569 } from "./config/2569";
import { calculateYear, ssoContribution } from "./engine";

// docs/TEST_PLAN.md §2.3: every golden case, every month, every line, to the satang.

const satang = (baht: string) => {
  const value = parseBaht(baht);
  if (value === null) throw new Error(`bad amount in golden file: ${baht}`);
  return value;
};

/**
 * The golden file stores gross after unpaid leave. Cases with unpaid leave project future months from
 * the contracted salary (the `base` list in docs/payroll_reference.py); the rest are paid in full.
 */
const CONTRACT_SALARY: Record<string, number> = {
  "unpaid-2-days-march-30000": 3_000_000,
  "unpaid-full-january-30000": 3_000_000,
  "unpaid-29-days-january-120000": 12_000_000,
  "unpaid-29-days-december-120000": 12_000_000,
};

describe("golden cases (docs/payroll-golden.json)", () => {
  const cases = Object.entries(golden.cases);

  it("covers all nine cases", () => {
    expect(cases).toHaveLength(9);
  });

  describe.each(cases)("%s", (name, golden) => {
    const months = golden.months.map(({ grossAfterUnpaid }) => {
      const gross = satang(grossAfterUnpaid);
      const baseSalary = CONTRACT_SALARY[name] ?? gross;
      // Back out the unpaid days from gross; the engine must then reproduce gross itself.
      const unpaidDays = ((baseSalary - gross) * config2569.unpaidLeaveDivisor) / baseSalary;
      return { baseSalary, unpaidDays, ssoEnrolled: true };
    });
    const results = calculateYear(config2569, months);

    it.each(golden.months)("month $month", (expected) => {
      const result = results[expected.month - 1]!;
      expect(result.month).toBe(expected.month);
      expect({ gross: result.gross, sso: result.sso, wht: result.wht, net: result.net }).toEqual({
        gross: satang(expected.grossAfterUnpaid),
        sso: satang(expected.sso),
        wht: satang(expected.wht),
        net: satang(expected.net),
      });
    });

    it("December's projected tax is the annual tax", () => {
      expect(results[11]!.projectedAnnualTax).toBe(satang(golden.annualTax));
    });
  });
});

describe("golden SSO table", () => {
  it.each(golden.sso)("wage $wage → $sso", ({ wage, sso }) => {
    expect(ssoContribution(config2569, satang(wage), true)).toBe(satang(sso));
  });
});
