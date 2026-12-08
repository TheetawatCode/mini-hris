import { config2569 } from "./2569";
import type { PayrollConfig } from "./types";

export type { PayrollConfig, TaxBracket } from "./types";

const CONFIGS: ReadonlyMap<number, PayrollConfig> = new Map([[config2569.taxYear, config2569]]);

/** No constants exist for the requested tax year. Never fall back to another year's values (SPEC A7). */
export class UnknownTaxYearError extends Error {
  constructor(readonly taxYear: number) {
    super(`ไม่มีค่าตั้งต้นการคำนวณเงินเดือนของปีภาษี ${taxYear}`);
    this.name = "UnknownTaxYearError";
  }
}

/** Constants for a Buddhist Era tax year, e.g. 2569. */
export function getPayrollConfig(taxYear: number): PayrollConfig {
  const config = CONFIGS.get(taxYear);
  if (!config) throw new UnknownTaxYearError(taxYear);
  return config;
}

/**
 * Lowest base salary HR may enter, in satang: the SSO minimum wage (A2), which keeps net ≥ 0 (SPEC §3.1).
 * Validation only, never payroll maths: a salary may be entered for a year whose constants do not exist yet
 * (a raise from next January), so the nearest configured year applies. The engine itself never does this.
 */
export function minBaseSalary(taxYear: number): number {
  const years = [...CONFIGS.keys()];
  const earlier = years.filter((year) => year <= taxYear);
  const nearest = earlier.length > 0 ? Math.max(...earlier) : Math.min(...years);
  return CONFIGS.get(nearest)!.sso.minWage;
}
