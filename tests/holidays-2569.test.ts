/**
 * The seed's 2569 holidays as shown for review in M7b (BACKLOG). The data is unchanged until the owner
 * confirms it; this pins the reviewed list so a later edit is a deliberate one.
 */
import { describe, expect, it } from "vitest";
import { HOLIDAYS_2569 } from "../prisma/seed";

const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

describe("HOLIDAYS_2569", () => {
  it("is the 21 days reviewed in M7b, in date order, each date once, all in 2569 (2026)", () => {
    const dates = HOLIDAYS_2569.map(([date]) => date);
    expect(dates).toHaveLength(21);
    expect(new Set(dates).size).toBe(21);
    expect(dates.toSorted()).toEqual(dates);
    for (const date of dates) {
      expect(date).toMatch(/^2026-\d{2}-\d{2}$/);
      expect(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(date);
    }
  });

  it("gives every weekend holiday a substitute weekday named ชดเชย…", () => {
    const weekend = HOLIDAYS_2569.filter(([date]) => weekday(date) === 0 || weekday(date) === 6);
    const substitutes = HOLIDAYS_2569.filter(([, name]) => name.startsWith("ชดเชย"));
    expect(weekend.map(([, name]) => name)).toEqual(substitutes.map(([, name]) => name.replace(/^ชดเชย/, "")));
    for (const [date] of substitutes) expect([1, 2, 3, 4, 5]).toContain(weekday(date));
  });
});
