import { describe, expect, it } from "vitest";
import { formatBaht, parseBaht } from "./money";

describe("parseBaht", () => {
  it.each([
    ["30000", 3_000_000],
    ["30,000", 3_000_000],
    ["32,450.50", 3_245_050],
    ["1650.5", 165_050],
    ["0.29", 29], // 0.29 * 100 is 28.999… in floating point
    [" 15000 ", 1_500_000],
  ])("%j → %i satang", (text, satang) => {
    expect(parseBaht(text)).toBe(satang);
  });

  it.each(["", "abc", "-1", "1.234", "1e5", "12.", ".5", "1,00", "100000000"])("rejects %j", (text) => {
    expect(parseBaht(text)).toBeNull();
  });
});

describe("formatBaht", () => {
  it.each([
    [3_245_000, "฿ 32,450.00"],
    [5, "฿ 0.05"],
    [0, "฿ 0.00"],
    [123_456_789, "฿ 1,234,567.89"],
  ])("%i → %s", (satang, text) => {
    expect(formatBaht(satang)).toBe(text);
  });

  it("refuses a non-integer", () => {
    expect(() => formatBaht(1.5)).toThrow();
  });
});
