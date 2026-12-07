/** Money is integer satang (CLAUDE.md rule 1). Text is converted digit by digit, never through a float. */

const BAHT_TEXT = /^(\d{1,8}|\d{1,2}(?:,\d{3}){1,2})(?:\.(\d{1,2}))?$/;

/** "32,450.50" → 3245050. Null when the text is not a non-negative amount with at most 2 decimals. */
export function parseBaht(text: string): number | null {
  const match = BAHT_TEXT.exec(text.trim());
  if (!match) return null;
  const [, whole = "", fraction = ""] = match;
  return Number(whole.replaceAll(",", "")) * 100 + Number(fraction.padEnd(2, "0"));
}

/** 3245000 → "฿ 32,450.00". */
export function formatBaht(satang: number): string {
  if (!Number.isSafeInteger(satang) || satang < 0) throw new RangeError(`not a satang amount: ${satang}`);
  const digits = String(satang).padStart(3, "0");
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ",");
  return `฿ ${whole}.${digits.slice(-2)}`;
}
