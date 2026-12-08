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
