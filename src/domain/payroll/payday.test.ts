import { describe, expect, it } from "vitest";
import { UnknownTaxYearError } from "./config";
import { nextPayday, paydayOf } from "./payday";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const holidays = new Set(["2026-12-31"]);

describe("payday: the last working day of the month (SPEC §3.4)", () => {
  it("is the last day when it is a working day", () => {
    expect(iso(paydayOf({ year: 2026, month: 9 }, new Set()))).toBe("2026-09-30");
  });

  it("skips Saturday and Sunday", () => {
    // 31 May 2026 is a Sunday.
    expect(iso(paydayOf({ year: 2026, month: 5 }, new Set()))).toBe("2026-05-29");
  });

  it("skips holidays", () => {
    expect(iso(paydayOf({ year: 2026, month: 12 }, holidays))).toBe("2026-12-30");
  });

  it("is this month's while it has not passed, the payday itself included", () => {
    expect(iso(nextPayday(day("2026-12-15"), holidays))).toBe("2026-12-30");
    expect(iso(nextPayday(day("2026-12-30"), holidays))).toBe("2026-12-30");
  });

  it("moves to next month once passed", () => {
    // October 2026 ends on a Saturday: payday Fri 30.
    expect(iso(nextPayday(day("2026-10-31"), new Set()))).toBe("2026-11-30");
  });

  it("never borrows another year's settings (A7)", () => {
    expect(() => nextPayday(day("2026-12-31"), holidays)).toThrow(UnknownTaxYearError);
    expect(() => nextPayday(day("2027-01-05"), holidays)).toThrow(UnknownTaxYearError);
  });
});
