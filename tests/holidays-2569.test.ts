/**
 * The seed's 2569 holidays as confirmed by the project owner in M7b (PR #16); sources in prisma/seed.ts.
 * Pins the confirmed list so a later edit is a deliberate one.
 */
import { describe, expect, it } from "vitest";
import { HOLIDAYS_2569 } from "../prisma/seed";

const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

describe("HOLIDAYS_2569", () => {
  it("is the 22 days confirmed in M7b, in date order, each date once, all in 2569 (2026)", () => {
    const dates = HOLIDAYS_2569.map(([date]) => date);
    expect(dates).toHaveLength(22);
    expect(new Set(dates).size).toBe(22);
    expect(dates.toSorted()).toEqual(dates);
    for (const date of dates) {
      expect(date).toMatch(/^2026-\d{2}-\d{2}$/);
      expect(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(date);
    }
  });

  it("has the cabinet's special day Fri 2 Jan, and not the withdrawn or Bangkok-only days", () => {
    const dates = new Map(HOLIDAYS_2569);
    expect(dates.get("2026-01-02")).toBe("วันหยุดพิเศษ");
    expect(dates.get("2026-06-01")).toBe("ชดเชยวันวิสาขบูชา");
    for (const date of ["2026-06-02", "2026-07-31", "2026-10-16"]) expect(dates.has(date)).toBe(false);
  });

  it("gives every weekend holiday a substitute weekday named ชดเชย…", () => {
    const weekend = HOLIDAYS_2569.filter(([date]) => weekday(date) === 0 || weekday(date) === 6);
    const substitutes = HOLIDAYS_2569.filter(([, name]) => name.startsWith("ชดเชย"));
    expect(weekend.map(([, name]) => name)).toEqual(substitutes.map(([, name]) => name.replace(/^ชดเชย/, "")));
    for (const [date] of substitutes) expect([1, 2, 3, 4, 5]).toContain(weekday(date));
  });
});
