import { describe, expect, it } from "vitest";
import {
  type LeaveSpan,
  addMonthsClamped,
  countLeave,
  daysToHalves,
  halvesInMonth,
  halvesToDays,
  isoDay,
  leaveSlots,
  validateSpan,
} from "./days";
import { LeaveRuleError } from "./errors";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const span = (start: string, end: string, startHalf: LeaveSpan["startHalf"] = null, endHalf: LeaveSpan["endHalf"] = null): LeaveSpan => ({
  start: d(start),
  end: d(end),
  startHalf,
  endHalf,
});
const NO_HOLIDAYS = new Set<string>();

function expectRule(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(LeaveRuleError);
    expect((error as LeaveRuleError).code).toBe(code);
    return;
  }
  throw new Error(`expected LeaveRuleError ${code}`);
}

// docs/TEST_PLAN.md section 3. 2026-12-14 is a Monday.
describe("countLeave (TEST_PLAN §3)", () => {
  it("Mon–Fri, one week, no holidays → 5 days", () => {
    expect(countLeave(span("2026-12-14", "2026-12-18"), NO_HOLIDAYS).halves).toBe(10);
  });

  it("Fri–Mon → 2 days (skips Sat–Sun)", () => {
    expect(countLeave(span("2026-12-18", "2026-12-21"), NO_HOLIDAYS).halves).toBe(4);
  });

  it("a Holiday inside the range takes off 1 day", () => {
    // 2026-12-31 (Thu) is a company holiday in this test.
    expect(countLeave(span("2026-12-28", "2026-12-31"), new Set(["2026-12-31"])).halves).toBe(6);
  });

  it("one day, morning half → 0.5 day", () => {
    expect(countLeave(span("2026-12-15", "2026-12-15", "MORNING"), NO_HOLIDAYS).halves).toBe(1);
  });

  it("one day, afternoon half → 0.5 day", () => {
    expect(countLeave(span("2026-12-15", "2026-12-15", "AFTERNOON"), NO_HOLIDAYS).halves).toBe(1);
  });

  it("starts Tue afternoon, ends Wed morning → 1 day", () => {
    expect(countLeave(span("2026-12-15", "2026-12-16", "AFTERNOON", "MORNING"), NO_HOLIDAYS).halves).toBe(2);
  });

  it("a half on a non-working day counts nothing", () => {
    // Sat afternoon → Mon: only Monday counts.
    expect(countLeave(span("2026-12-19", "2026-12-21", "AFTERNOON"), NO_HOLIDAYS).halves).toBe(2);
  });

  it("starts and ends on a Saturday → 0 days, cannot be submitted", () => {
    expect(countLeave(span("2026-12-19", "2026-12-19"), NO_HOLIDAYS).halves).toBe(0);
    expectRule(() => validateSpan(span("2026-12-19", "2026-12-19"), NO_HOLIDAYS), "NO_WORKING_DAYS");
  });

  it("endDate before startDate → error", () => {
    expectRule(() => validateSpan(span("2026-12-18", "2026-12-14"), NO_HOLIDAYS), "END_BEFORE_START");
  });

  it("crosses the year (29 Dec – 2 Jan) → split by year", () => {
    // Tue 29, Wed 30, Thu 31 Dec 2026; Fri 1 Jan 2027 is a holiday; Sat 2 Jan.
    const result = countLeave(span("2026-12-29", "2027-01-02"), new Set(["2027-01-01"]));
    expect(result.halves).toBe(6);
    expect(result.byYear).toEqual(new Map([[2026, 6]]));

    const noHoliday = countLeave(span("2026-12-29", "2027-01-02"), NO_HOLIDAYS);
    expect(noHoliday.byYear).toEqual(new Map([[2026, 6], [2027, 2]]));
  });
});

describe("validateSpan: half-day shapes", () => {
  it("accepts full days, a single half, and afternoon-start / morning-end ranges", () => {
    expect(validateSpan(span("2026-12-14", "2026-12-18"), NO_HOLIDAYS).halves).toBe(10);
    expect(validateSpan(span("2026-12-15", "2026-12-15", "MORNING"), NO_HOLIDAYS).halves).toBe(1);
    expect(validateSpan(span("2026-12-14", "2026-12-18", "AFTERNOON", "MORNING"), NO_HOLIDAYS).halves).toBe(8);
  });

  it("a single day gives its half in startHalf only", () => {
    expectRule(() => validateSpan(span("2026-12-15", "2026-12-15", null, "MORNING"), NO_HOLIDAYS), "BAD_HALF");
  });

  it("a range cannot start in the morning half or end in the afternoon half", () => {
    expectRule(() => validateSpan(span("2026-12-15", "2026-12-16", "MORNING"), NO_HOLIDAYS), "BAD_HALF");
    expectRule(() => validateSpan(span("2026-12-15", "2026-12-16", null, "AFTERNOON"), NO_HOLIDAYS), "BAD_HALF");
  });

  it("rejects a range longer than a year", () => {
    expectRule(() => validateSpan(span("2026-01-01", "2027-01-02"), NO_HOLIDAYS), "TOO_LONG");
  });
});

describe("leaveSlots", () => {
  it("lists working half-days in order", () => {
    expect(leaveSlots(span("2026-12-15", "2026-12-16", "AFTERNOON", "MORNING"), NO_HOLIDAYS)).toEqual([
      { day: "2026-12-15", half: "AFTERNOON" },
      { day: "2026-12-16", half: "MORNING" },
    ]);
  });
});

describe("halves ↔ decimal days (no floats)", () => {
  it.each([
    [0, "0.0"],
    [1, "0.5"],
    [2, "1.0"],
    [5, "2.5"],
    [60, "30.0"],
  ])("%i halves ↔ %s", (halves, days) => {
    expect(halvesToDays(halves)).toBe(days);
    expect(daysToHalves(days)).toBe(halves);
  });

  it.each(["2", "2.50", "-1"])("parses Prisma's decimal output %s", (value) => {
    expect(daysToHalves(value)).toBe(value === "-1" ? -2 : value === "2" ? 4 : 5);
  });

  it.each(["2.3", "abc", "", "1.25"])("rejects %s", (value) => {
    expect(() => daysToHalves(value)).toThrow();
  });

  it("rejects a non-integer number of halves", () => {
    expect(() => halvesToDays(1.5)).toThrow();
    expect(() => halvesToDays(-1)).toThrow();
  });
});

describe("addMonthsClamped", () => {
  it.each([
    ["2025-12-22", 12, "2026-12-22"],
    ["2024-02-29", 12, "2025-02-28"], // no 29 Feb: last day of the month (confirmed)
    ["2028-02-29", 48, "2032-02-29"],
    ["2026-01-31", 1, "2026-02-28"],
    ["2026-03-15", 0, "2026-03-15"],
  ])("%s + %i months → %s", (from, months, expected) => {
    expect(isoDay(addMonthsClamped(d(from), months))).toBe(expected);
  });
});

// Unpaid leave is charged to the payroll month each half-day falls in (SPEC §3.3).
describe("halvesInMonth", () => {
  it("splits a leave over a month end: Thu 29 Oct – Tue 3 Nov 2569", () => {
    const leave = span("2026-10-29", "2026-11-03", "AFTERNOON", "MORNING");
    expect(halvesInMonth(leave, NO_HOLIDAYS, 2026, 10)).toBe(3); // Thu afternoon + Fri
    expect(halvesInMonth(leave, NO_HOLIDAYS, 2026, 11)).toBe(3); // Mon + Tue morning
    expect(halvesInMonth(leave, NO_HOLIDAYS, 2026, 12)).toBe(0);
  });

  it("splits over New Year by year as well as month", () => {
    const leave = span("2026-12-31", "2027-01-04");
    expect(halvesInMonth(leave, new Set(["2026-12-31"]), 2026, 12)).toBe(0);
    expect(halvesInMonth(leave, NO_HOLIDAYS, 2027, 1)).toBe(4); // Fri 1 + Mon 4
    expect(halvesInMonth(leave, NO_HOLIDAYS, 2026, 1)).toBe(0);
  });
});
