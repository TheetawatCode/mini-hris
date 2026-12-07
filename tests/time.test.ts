import { describe, expect, it } from "vitest";
import { bangkokToday } from "@/server/time";

describe("bangkokToday", () => {
  it.each([
    ["2026-12-07T16:30:00.000Z", "2026-12-07"], // 23:30 Bangkok
    ["2026-12-07T17:30:00.000Z", "2026-12-08"], // 00:30 Bangkok, next day
    ["2026-12-31T17:00:00.000Z", "2027-01-01"], // new year in Bangkok first
    ["2026-01-01T00:00:00.000Z", "2026-01-01"],
  ])("%s → %s", (instant, expected) => {
    expect(bangkokToday(new Date(instant)).toISOString()).toBe(`${expected}T00:00:00.000Z`);
  });
});
