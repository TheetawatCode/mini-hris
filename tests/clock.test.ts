import { describe, expect, it } from "vitest";
import { businessToday, demoToday, parseIsoDay } from "@/server/clock";

const iso = (date: Date) => date.toISOString().slice(0, 10);

describe("businessToday", () => {
  it("uses DEMO_TODAY when DEMO_MODE=true, whatever the real time", () => {
    const today = businessToday({ DEMO_MODE: "true", DEMO_TODAY: "2026-12-15" }, () => new Date("2030-01-01T00:00:00Z"));
    expect(today.toISOString()).toBe("2026-12-15T00:00:00.000Z");
  });

  it.each([undefined, "false", "TRUE", ""])("ignores DEMO_TODAY when DEMO_MODE=%s", (mode) => {
    const today = businessToday({ DEMO_MODE: mode, DEMO_TODAY: "2026-12-15" }, () => new Date("2027-03-01T05:00:00Z"));
    expect(iso(today)).toBe("2027-03-01");
  });

  it.each([
    ["2026-12-07T16:30:00.000Z", "2026-12-07"], // 23:30 Bangkok
    ["2026-12-07T17:30:00.000Z", "2026-12-08"], // 00:30 Bangkok, next day
  ])("outside demo mode uses the Bangkok calendar day: %s → %s", (instant, expected) => {
    expect(iso(businessToday({ DEMO_MODE: "false" }, () => new Date(instant)))).toBe(expected);
  });

  it("reads the real clock by default", () => {
    const before = Date.now();
    const today = businessToday({});
    expect(Math.abs(today.getTime() - before)).toBeLessThan(2 * 24 * 60 * 60 * 1000);
  });
});

describe("demoToday", () => {
  it.each([undefined, "", "15/12/2026", "2026-02-30", "2569-12-15x"])(
    "throws on a bad DEMO_TODAY in demo mode: %s",
    (value) => {
      expect(() => demoToday({ DEMO_MODE: "true", DEMO_TODAY: value })).toThrow(/DEMO_TODAY/);
    },
  );

  it("is null outside demo mode", () => {
    expect(demoToday({ DEMO_MODE: "false", DEMO_TODAY: "garbage" })).toBeNull();
  });
});

describe("parseIsoDay", () => {
  it("rejects impossible days", () => {
    expect(parseIsoDay("2026-02-29")).toBeNull();
    expect(parseIsoDay("2028-02-29")?.toISOString()).toBe("2028-02-29T00:00:00.000Z");
  });
});
