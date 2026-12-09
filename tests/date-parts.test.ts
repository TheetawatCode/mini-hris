import { describe, expect, it } from "vitest";
import { dateFromParts, daysInMonth, partsFromIso } from "@/components/date-parts";

describe("partsFromIso", () => {
  it("shows the Buddhist Era year", () => {
    expect(partsFromIso("2026-12-15")).toEqual({ day: "15", month: "12", year: "2569" });
    expect(partsFromIso("2027-01-05")).toEqual({ day: "5", month: "1", year: "2570" });
  });

  it("gives empty parts for an empty or malformed value", () => {
    for (const value of ["", "2026-12", "15/12/2026", "abcd-ef-gh"]) {
      expect(partsFromIso(value)).toEqual({ day: "", month: "", year: "" });
    }
  });
});

describe("dateFromParts", () => {
  it("returns the ISO day (Gregorian) for a Buddhist Era year", () => {
    expect(dateFromParts({ day: "15", month: "12", year: "2569" })).toBe("2026-12-15");
    expect(dateFromParts({ day: "5", month: "1", year: "2570" })).toBe("2027-01-05");
  });

  it("round-trips with partsFromIso", () => {
    for (const iso of ["2026-12-15", "2027-02-28", "2028-02-29", "2000-01-01"]) {
      expect(dateFromParts(partsFromIso(iso))).toBe(iso);
    }
  });

  it("is empty until day, month and a four-digit year are all there", () => {
    expect(dateFromParts({ day: "", month: "12", year: "2569" })).toBe("");
    expect(dateFromParts({ day: "15", month: "", year: "2569" })).toBe("");
    expect(dateFromParts({ day: "15", month: "12", year: "" })).toBe("");
    expect(dateFromParts({ day: "15", month: "12", year: "256" })).toBe("");
  });

  it("is empty for a day that does not exist", () => {
    expect(dateFromParts({ day: "30", month: "2", year: "2570" })).toBe("");
    expect(dateFromParts({ day: "29", month: "2", year: "2570" })).toBe(""); // 2027 is not a leap year
    expect(dateFromParts({ day: "31", month: "4", year: "2569" })).toBe("");
  });

  it("accepts 29 February of a leap year", () => {
    expect(dateFromParts({ day: "29", month: "2", year: "2571" })).toBe("2028-02-29");
  });

  it("refuses a Gregorian year typed into the Buddhist Era field", () => {
    expect(dateFromParts({ day: "15", month: "12", year: "2026" })).toBe("");
  });

  it("refuses years far outside what an HR date can be", () => {
    expect(dateFromParts({ day: "1", month: "1", year: "2399" })).toBe("");
    expect(dateFromParts({ day: "1", month: "1", year: "2743" })).toBe("2200-01-01"); // the last year allowed
    expect(dateFromParts({ day: "1", month: "1", year: "2744" })).toBe("");
  });
});

describe("daysInMonth", () => {
  it("offers 31 days until a month is chosen", () => {
    expect(daysInMonth({ month: "", year: "" })).toBe(31);
  });

  it("follows the month, and the year for February", () => {
    expect(daysInMonth({ month: "4", year: "2569" })).toBe(30);
    expect(daysInMonth({ month: "12", year: "" })).toBe(31);
    expect(daysInMonth({ month: "2", year: "2570" })).toBe(28);
    expect(daysInMonth({ month: "2", year: "2571" })).toBe(29);
  });

  it("keeps 29 February available while the year is unknown", () => {
    expect(daysInMonth({ month: "2", year: "" })).toBe(29);
    expect(daysInMonth({ month: "2", year: "25" })).toBe(29);
  });
});
