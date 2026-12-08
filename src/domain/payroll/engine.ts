/**
 * Monthly payroll engine (SPEC §4). Pure: tax-year constants come in as `config`, nothing reads time or env.
 *
 * Every amount in and out is integer satang. Intermediate maths uses decimal.js; each line is rounded
 * half-up to the satang once, at its end (§4.1). SSO is rounded to whole baht (A2). The projected annual
 * tax is never rounded before the withholding is derived from it, matching docs/payroll_reference.py.
 */
import Decimal from "decimal.js";
import type { PayrollConfig } from "./config";

/** Precision well beyond any salary × 12 in satang; divisions by 30 or by months left never lose a satang. */
const Dec = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

const SATANG_PER_BAHT = 100;
const MONTHS_PER_YEAR = 12;

export type YearToDate = {
  /** Sums over months 1 … month − 1 of the same tax year, in satang. */
  readonly gross: number;
  readonly sso: number;
  readonly wht: number;
};

export type MonthInput = {
  /** 1–12. */
  readonly month: number;
  /** Contracted monthly salary in satang; future months are projected from it (§4.3). */
  readonly baseSalary: number;
  /** Unpaid leave in this month, in steps of 0.5 day. */
  readonly unpaidDays: number;
  /** Insured under section 33. */
  readonly ssoEnrolled: boolean;
  readonly ytd: YearToDate;
};

export type MonthResult = {
  readonly month: number;
  readonly baseSalary: number;
  readonly unpaidDeduction: number;
  readonly gross: number;
  readonly sso: number;
  /** Withholding tax actually deducted this month. */
  readonly wht: number;
  /** Withholding that A8 could not deduct because it exceeded gross − SSO. 0 in a normal month. */
  readonly whtShortfall: number;
  readonly net: number;
  /** Annual tax projected this month (exact in December, r = 1), rounded to the satang for display. */
  readonly projectedAnnualTax: number;
};

const toSatang = (value: Decimal) => value.toDecimalPlaces(0, Dec.ROUND_HALF_UP).toNumber();

function assertSatang(value: number, name: string) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${name} must be a non-negative integer of satang: ${value}`);
}

function assertUnpaidDays(days: number) {
  if (!Number.isInteger(days * 2) || days < 0) throw new RangeError(`unpaidDays must be ≥ 0 in steps of 0.5: ${days}`);
}

/** round2(base × days ÷ divisor), rounded once over all days and never more than the salary (A3). */
export function unpaidDeduction(config: PayrollConfig, baseSalary: number, unpaidDays: number): number {
  const deduction = toSatang(new Dec(baseSalary).times(unpaidDays).dividedBy(config.unpaidLeaveDivisor));
  return Math.min(deduction, baseSalary);
}

/** Employee SSO: wage clamped to the min/max base × rate, rounded half-up to whole baht. No wage → 0 (A1, A2). */
export function ssoContribution(config: PayrollConfig, wage: number, enrolled: boolean): number {
  if (!enrolled || wage <= 0) return 0;
  const { rate, minWage, maxWage } = config.sso;
  const base = Math.min(Math.max(wage, minWage), maxWage);
  const baht = new Dec(base).times(rate).dividedBy(SATANG_PER_BAHT).toDecimalPlaces(0, Dec.ROUND_HALF_UP);
  return baht.times(SATANG_PER_BAHT).toNumber();
}

/** Tax on annual net income (satang) by the progressive brackets. Exact: fractions of a satang are kept. */
export function progressiveTax(config: PayrollConfig, netIncome: Decimal.Value): Decimal {
  const income = Dec.max(0, netIncome);
  let tax = new Dec(0);
  let lower = new Dec(0);
  for (const { upTo, rate } of config.brackets) {
    const upper = upTo === null ? income : Dec.min(income, upTo);
    if (upper.greaterThan(lower)) tax = tax.plus(upper.minus(lower).times(rate));
    if (upTo === null) break;
    lower = new Dec(upTo);
  }
  return tax;
}

/** One employee, one month (SPEC §4.2 and the cumulative withholding of §4.3, capped by A8). */
export function calculateMonth(config: PayrollConfig, input: MonthInput): MonthResult {
  const { month, baseSalary, unpaidDays, ssoEnrolled, ytd } = input;
  if (!Number.isInteger(month) || month < 1 || month > MONTHS_PER_YEAR) throw new RangeError(`month must be 1–12: ${month}`);
  assertSatang(baseSalary, "baseSalary");
  assertUnpaidDays(unpaidDays);
  assertSatang(ytd.gross, "ytd.gross");
  assertSatang(ytd.sso, "ytd.sso");
  assertSatang(ytd.wht, "ytd.wht");

  const deduction = unpaidDeduction(config, baseSalary, unpaidDays);
  const gross = baseSalary - deduction;
  const sso = ssoContribution(config, gross, ssoEnrolled);

  // Months left including this one; future months are projected from the base salary, not this gross.
  const monthsLeft = MONTHS_PER_YEAR + 1 - month;
  const futureMonths = monthsLeft - 1;
  const income = new Dec(ytd.gross).plus(gross).plus(new Dec(baseSalary).times(futureMonths));
  const ssoForYear = new Dec(ytd.sso).plus(sso).plus(new Dec(ssoContribution(config, baseSalary, ssoEnrolled)).times(futureMonths));
  const expense = Dec.min(income.times(config.expense.rate), config.expense.cap);
  const netIncome = income.minus(expense).minus(config.personalAllowance).minus(ssoForYear);
  const annualTax = progressiveTax(config, netIncome);

  const due = Math.max(0, toSatang(annualTax.minus(ytd.wht).dividedBy(monthsLeft)));
  // A8: never withhold more than is left to pay.
  const wht = Math.min(due, Math.max(0, gross - sso));

  return {
    month,
    baseSalary,
    unpaidDeduction: deduction,
    gross,
    sso,
    wht,
    whtShortfall: due - wht,
    net: gross - sso - wht,
    projectedAnnualTax: toSatang(annualTax),
  };
}

export type YearMonthInput = Omit<MonthInput, "month" | "ytd">;

/** Months of one tax year from January, each fed the year-to-date totals of the months before it (A6). */
export function calculateYear(config: PayrollConfig, months: readonly YearMonthInput[]): MonthResult[] {
  if (months.length > MONTHS_PER_YEAR) throw new RangeError(`a tax year has at most 12 months: ${months.length}`);
  const results: MonthResult[] = [];
  let ytd: YearToDate = { gross: 0, sso: 0, wht: 0 };
  for (const [index, input] of months.entries()) {
    const result = calculateMonth(config, { ...input, month: index + 1, ytd });
    results.push(result);
    ytd = { gross: ytd.gross + result.gross, sso: ytd.sso + result.sso, wht: ytd.wht + result.wht };
  }
  return results;
}
