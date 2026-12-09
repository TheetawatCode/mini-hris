import type { PayrollConfig } from "./types";

/** Tax year 2569 (Jan–Dec 2026). Sources and status: SPEC §4.4, assumptions A1–A4. Amounts in satang. */
export const config2569: PayrollConfig = {
  taxYear: 2569,
  payday: "LAST_WORKING_DAY",
  unpaidLeaveDivisor: 30,
  sso: { rate: "0.05", minWage: 165_000, maxWage: 1_750_000 },
  expense: { rate: "0.5", cap: 10_000_000 },
  personalAllowance: 6_000_000,
  brackets: [
    { upTo: 15_000_000, rate: "0" },
    { upTo: 30_000_000, rate: "0.05" },
    { upTo: 50_000_000, rate: "0.10" },
    { upTo: 75_000_000, rate: "0.15" },
    { upTo: 100_000_000, rate: "0.20" },
    { upTo: 200_000_000, rate: "0.25" },
    { upTo: 500_000_000, rate: "0.30" },
    { upTo: null, rate: "0.35" },
  ],
};
