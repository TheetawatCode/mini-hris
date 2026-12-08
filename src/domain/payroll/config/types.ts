/**
 * Constants for one Thai tax year (SPEC §4, CLAUDE.md rule 7). Money is integer satang;
 * rates are decimal strings so they reach decimal.js without passing through a float.
 */
export type TaxBracket = {
  /** Upper bound of net income for this rate, in satang. `null` = no upper bound (top bracket). */
  readonly upTo: number | null;
  readonly rate: string;
};

export type PayrollConfig = {
  readonly taxYear: number;
  /** When salary is paid. Informational (dashboard); no figure depends on it. */
  readonly payday: "LAST_WORKING_DAY";
  /** Divisor for the daily rate used by the unpaid-leave deduction (A3). */
  readonly unpaidLeaveDivisor: number;
  /** Social security, section 33 (A1, A2). Wages are clamped to [minWage, maxWage]. */
  readonly sso: { readonly rate: string; readonly minWage: number; readonly maxWage: number };
  /** Employment expense deduction: `rate` of income, at most `cap` (A4). */
  readonly expense: { readonly rate: string; readonly cap: number };
  /** Personal allowance (A4). */
  readonly personalAllowance: number;
  /** Progressive rates on net income, lowest first (SPEC §4.3). */
  readonly brackets: readonly TaxBracket[];
};
