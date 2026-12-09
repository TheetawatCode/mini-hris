import { describe, expect, it } from "vitest";
import type { LeaveSpan } from "./days";
import { LeaveRuleError } from "./errors";
import {
  type ExistingLeave,
  assertTransition,
  attachmentRequired,
  canCancel,
  checkBalance,
  checkEligibility,
  eligibleFrom,
  findOverlap,
  formatThaiDate,
  holidayChangeAffects,
  isInLockedPeriod,
  lockedThrough,
  overdrawnYears,
  remainingHalves,
} from "./rules";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const span = (start: string, end: string, startHalf: LeaveSpan["startHalf"] = null, endHalf: LeaveSpan["endHalf"] = null): LeaveSpan => ({
  start: d(start),
  end: d(end),
  startHalf,
  endHalf,
});
const leave = (id: string, status: ExistingLeave["status"], s: LeaveSpan): ExistingLeave => ({ id, status, span: s });
const NO_HOLIDAYS = new Set<string>();

function ruleError(fn: () => unknown): LeaveRuleError {
  try {
    fn();
  } catch (error) {
    if (error instanceof LeaveRuleError) return error;
    throw error;
  }
  throw new Error("expected LeaveRuleError");
}

describe("remainingHalves (TEST_PLAN §3)", () => {
  it("entitlement 6, approved 2, pending 1.5 → 2.5", () => {
    const existing = [
      leave("a", "APPROVED", span("2026-03-02", "2026-03-03")), // 2
      leave("p", "PENDING", span("2026-12-21", "2026-12-22", null, "MORNING")), // 1.5
      leave("r", "REJECTED", span("2026-05-04", "2026-05-08")),
      leave("c", "CANCELLED", span("2026-06-01", "2026-06-05")),
      leave("x", "DRAFT", span("2026-07-06", "2026-07-10")),
    ];
    expect(remainingHalves({ entitlementDays: 6, existing, year: 2026, holidays: NO_HOLIDAYS })).toBe(5);
  });

  it("only counts the part of a cross-year leave that falls in the year asked", () => {
    const existing = [leave("y", "APPROVED", span("2026-12-30", "2027-01-05"))]; // 2 in 2026, 3 in 2027
    expect(remainingHalves({ entitlementDays: 6, existing, year: 2026, holidays: NO_HOLIDAYS })).toBe(8);
    expect(remainingHalves({ entitlementDays: 6, existing, year: 2027, holidays: NO_HOLIDAYS })).toBe(6);
  });
});

describe("checkBalance", () => {
  const base = { entitlementDays: 6, typeName: "ลาพักร้อน", holidays: NO_HOLIDAYS };

  it("passes when the request fits", () => {
    expect(() => checkBalance({ ...base, paid: true, existing: [], request: span("2026-12-14", "2026-12-18") })).not.toThrow();
  });

  it("over the balance → error with the remaining days (TEST_PLAN §3)", () => {
    const existing = [leave("a", "APPROVED", span("2026-03-02", "2026-03-04"))]; // 3 used, 3 left
    const error = ruleError(() =>
      checkBalance({ ...base, paid: true, existing, request: span("2026-12-14", "2026-12-17") }),
    );
    expect(error.code).toBe("INSUFFICIENT_BALANCE");
    expect(error.field).toBe("leaveTypeId");
    expect(error.message).toBe("ยอดลาพักร้อนปี 2569 คงเหลือ 3 วัน แต่ใบลานี้ใช้ 4 วัน");
  });

  it("unpaid leave is never limited by the balance", () => {
    expect(() =>
      checkBalance({ ...base, entitlementDays: 0, paid: false, existing: [], request: span("2026-12-14", "2026-12-18") }),
    ).not.toThrow();
  });

  it("checks each year of a cross-year request against that year's balance", () => {
    const existing = [leave("a", "APPROVED", span("2027-01-04", "2027-01-08"))]; // 2027: 5 used, 1 left
    const error = ruleError(() =>
      checkBalance({ ...base, paid: true, existing, request: span("2026-12-30", "2027-01-12") }),
    );
    // 2026 part (30–31 Dec) fits; the 2027 part is 1 + 5 + 2 = 8 days.
    expect(error.message).toBe("ยอดลาพักร้อนปี 2570 คงเหลือ 1 วัน แต่ใบลานี้ใช้ 8 วัน");
  });

  it("shows half days in the message", () => {
    const existing = [leave("a", "PENDING", span("2026-03-02", "2026-03-06", "AFTERNOON"))]; // 4.5
    const error = ruleError(() =>
      checkBalance({ ...base, paid: true, existing, request: span("2026-12-14", "2026-12-15") }),
    );
    expect(error.message).toBe("ยอดลาพักร้อนปี 2569 คงเหลือ 1.5 วัน แต่ใบลานี้ใช้ 2 วัน");
  });
});

describe("findOverlap (TEST_PLAN §3)", () => {
  it("overlaps a PENDING or APPROVED leave of your own → returned", () => {
    const pending = leave("p", "PENDING", span("2026-12-21", "2026-12-22"));
    expect(findOverlap(span("2026-12-22", "2026-12-23"), [pending], NO_HOLIDAYS)).toBe(pending);
    const approved = leave("a", "APPROVED", span("2026-12-21", "2026-12-21"));
    expect(findOverlap(span("2026-12-18", "2026-12-21"), [approved], NO_HOLIDAYS)).toBe(approved);
  });

  it("overlaps only REJECTED / CANCELLED / DRAFT leave → passes", () => {
    const existing = [
      leave("r", "REJECTED", span("2026-12-21", "2026-12-22")),
      leave("c", "CANCELLED", span("2026-12-21", "2026-12-22")),
      leave("x", "DRAFT", span("2026-12-21", "2026-12-22")),
    ];
    expect(findOverlap(span("2026-12-21", "2026-12-22"), existing, NO_HOLIDAYS)).toBeNull();
  });

  it("morning half of an old leave and afternoon half of a new one on the same day do not overlap", () => {
    const morning = leave("m", "APPROVED", span("2026-12-21", "2026-12-21", "MORNING"));
    expect(findOverlap(span("2026-12-21", "2026-12-21", "AFTERNOON"), [morning], NO_HOLIDAYS)).toBeNull();
    expect(findOverlap(span("2026-12-21", "2026-12-21"), [morning], NO_HOLIDAYS)).toBe(morning);
  });

  it("ranges that only share a weekend do not overlap", () => {
    const friToSat = leave("f", "APPROVED", span("2026-12-18", "2026-12-19"));
    expect(findOverlap(span("2026-12-19", "2026-12-21"), [friToSat], NO_HOLIDAYS)).toBeNull();
  });
});

describe("eligibility by length of service", () => {
  const vacation = { typeName: "ลาพักร้อน", minServiceMonths: 12, employeeStart: d("2025-12-22") };

  it("eligibleFrom adds the months, clamping to the month end", () => {
    expect(eligibleFrom(d("2025-12-22"), 12)).toEqual(d("2026-12-22"));
    expect(eligibleFrom(d("2024-02-29"), 12)).toEqual(d("2025-02-28"));
  });

  it("the day before eligibility → refused with the date in Buddhist Era", () => {
    const error = ruleError(() => checkEligibility({ ...vacation, request: span("2026-12-21", "2026-12-21") }));
    expect(error.code).toBe("NOT_YET_ELIGIBLE");
    expect(error.field).toBe("startDate");
    expect(error.message).toBe("มีสิทธิ์ลาพักร้อนตั้งแต่ 22 ธ.ค. 2569");
  });

  it("exactly on the eligibility day → allowed", () => {
    expect(() => checkEligibility({ ...vacation, request: span("2026-12-22", "2026-12-23") })).not.toThrow();
  });

  it("a leave that straddles the eligibility day → refused as a whole", () => {
    expect(ruleError(() => checkEligibility({ ...vacation, request: span("2026-12-21", "2026-12-23") })).code).toBe(
      "NOT_YET_ELIGIBLE",
    );
  });

  it("joined on 29 Feb → eligible on 28 Feb a year later", () => {
    const leapJoiner = { ...vacation, employeeStart: d("2024-02-29") };
    expect(() => checkEligibility({ ...leapJoiner, request: span("2025-02-28", "2025-02-28") })).not.toThrow();
    expect(ruleError(() => checkEligibility({ ...leapJoiner, request: span("2025-02-27", "2025-02-27") })).message).toBe(
      "มีสิทธิ์ลาพักร้อนตั้งแต่ 28 ก.พ. 2568",
    );
  });

  it("types with no minimum service are open from the first day", () => {
    expect(() =>
      checkEligibility({ ...vacation, minServiceMonths: 0, request: span("2025-12-22", "2025-12-22") }),
    ).not.toThrow();
  });
});

describe("locked payroll period", () => {
  it("lockedThrough is the last day of the latest LOCKED month", () => {
    expect(lockedThrough({ year: 2026, month: 11 })).toEqual(d("2026-11-30"));
    expect(lockedThrough({ year: 2026, month: 12 })).toEqual(d("2026-12-31"));
    expect(lockedThrough({ year: 2028, month: 2 })).toEqual(d("2028-02-29"));
    expect(lockedThrough(null)).toBeNull();
  });

  it("a leave with any day on or before that date is locked", () => {
    const through = d("2026-11-30");
    expect(isInLockedPeriod(span("2026-11-30", "2026-12-01"), through)).toBe(true);
    expect(isInLockedPeriod(span("2026-11-02", "2026-11-03"), through)).toBe(true);
    expect(isInLockedPeriod(span("2026-12-01", "2026-12-02"), through)).toBe(false);
    expect(isInLockedPeriod(span("2026-11-02", "2026-11-03"), null)).toBe(false);
  });
});

describe("canCancel: only before the leave starts", () => {
  const today = d("2026-12-15");
  it.each([
    ["PENDING", "2026-12-16", true],
    ["APPROVED", "2026-12-16", true],
    ["PENDING", "2026-12-15", false], // the leave starts today
    ["APPROVED", "2026-12-14", false],
    ["DRAFT", "2026-12-01", true], // a draft can always be withdrawn
    ["REJECTED", "2026-12-20", false],
    ["CANCELLED", "2026-12-20", false],
  ] as const)("%s starting %s → %s", (status, start, expected) => {
    expect(canCancel(status, d(start), today)).toBe(expected);
  });
});

describe("assertTransition", () => {
  it.each([
    ["DRAFT", "edit", "DRAFT"],
    ["DRAFT", "submit", "PENDING"],
    ["PENDING", "approve", "APPROVED"],
    ["PENDING", "reject", "REJECTED"],
    ["DRAFT", "cancel", "CANCELLED"],
    ["PENDING", "cancel", "CANCELLED"],
    ["APPROVED", "cancel", "CANCELLED"],
  ] as const)("%s --%s--> %s", (from, action, to) => {
    expect(assertTransition(from, action)).toBe(to);
  });

  it.each([
    ["PENDING", "edit"],
    ["PENDING", "submit"],
    ["APPROVED", "approve"],
    ["REJECTED", "approve"],
    ["DRAFT", "approve"],
    ["APPROVED", "reject"],
    ["CANCELLED", "cancel"],
    ["REJECTED", "cancel"],
  ] as const)("%s --%s--> refused", (from, action) => {
    const error = ruleError(() => assertTransition(from, action));
    expect(error.code).toBe("INVALID_STATUS");
  });
});

describe("attachmentRequired", () => {
  it("sick leave of 3 working days or more needs a file", () => {
    expect(attachmentRequired(3, 6)).toBe(true);
    expect(attachmentRequired(3, 7)).toBe(true);
    expect(attachmentRequired(3, 5)).toBe(false); // 2.5 days
    expect(attachmentRequired(null, 20)).toBe(false);
  });
});

describe("formatThaiDate", () => {
  it("shows the Buddhist Era year", () => {
    expect(formatThaiDate(d("2026-12-15"))).toBe("15 ธ.ค. 2569");
  });
});

describe("holidayChangeAffects (M6b: a holiday under live leave is refused)", () => {
  // Mon 4 – Fri 8 Jan 2027.
  const week = span("2027-01-04", "2027-01-08");

  it("a weekday inside the leave changes its working days", () => {
    expect(holidayChangeAffects(week, "2027-01-06", NO_HOLIDAYS)).toBe(true);
  });

  it("a day outside the leave does not", () => {
    expect(holidayChangeAffects(week, "2027-01-11", NO_HOLIDAYS)).toBe(false);
  });

  it("a weekend inside the leave does not (Fri–Mon over Sat 9)", () => {
    expect(holidayChangeAffects(span("2027-01-08", "2027-01-11"), "2027-01-09", NO_HOLIDAYS)).toBe(false);
  });

  it("removing an existing holiday inside the leave does (it would become a working day)", () => {
    expect(holidayChangeAffects(week, "2027-01-06", new Set(["2027-01-06"]))).toBe(true);
  });

  it("half days: the covered half of the first day counts", () => {
    expect(holidayChangeAffects(span("2027-01-04", "2027-01-05", "AFTERNOON"), "2027-01-04", NO_HOLIDAYS)).toBe(true);
  });
});

describe("overdrawnYears (M6b: lowering daysPerYear below what is held)", () => {
  const held = [
    leave("a", "APPROVED", span("2026-12-21", "2026-12-25")), // 5 days in 2569
    leave("b", "PENDING", span("2027-01-04", "2027-01-05")), // 2 days in 2570
    leave("c", "REJECTED", span("2027-02-01", "2027-02-26")), // holds nothing
  ];

  it("lists each year from `fromYear` on where held leave exceeds the new entitlement", () => {
    expect(overdrawnYears({ entitlementDays: 1, existing: held, holidays: NO_HOLIDAYS, fromYear: 2026 })).toEqual([2026, 2027]);
  });

  it("only years over the limit", () => {
    expect(overdrawnYears({ entitlementDays: 4, existing: held, holidays: NO_HOLIDAYS, fromYear: 2026 })).toEqual([2026]);
  });

  it("ignores years before `fromYear`", () => {
    expect(overdrawnYears({ entitlementDays: 1, existing: held, holidays: NO_HOLIDAYS, fromYear: 2027 })).toEqual([2027]);
  });

  it("exactly used up is fine", () => {
    expect(overdrawnYears({ entitlementDays: 5, existing: held, holidays: NO_HOLIDAYS, fromYear: 2026 })).toEqual([]);
  });
});
