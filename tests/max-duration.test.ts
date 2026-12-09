/**
 * The payroll pages run calculate/approve/lock as Server Actions, which take the page's maxDuration
 * (M7b). It must fit the Vercel Hobby ceiling and leave room for the transaction timeout.
 * Next reads maxDuration statically, so the test reads the source as Next does.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAYROLL_TRANSACTION } from "@/server/services/payroll";

/** Vercel Hobby, Fluid compute (on by default): default and maximum 300 s (vercel.com/docs/functions/configuring-functions/duration, Dec 2026). */
const HOBBY_MAX_SECONDS = 300;

const PAGES = ["app/(app)/hr/payroll/page.tsx", "app/(app)/hr/payroll/[runId]/page.tsx"];

describe.each(PAGES)("%s maxDuration", (page) => {
  const source = readFileSync(page, "utf8");
  const match = /^export const maxDuration = (\d+);$/m.exec(source);

  it("is a literal number of seconds", () => {
    expect(match).not.toBeNull();
  });

  it("fits Vercel Hobby and outlasts the payroll transaction (wait + run)", () => {
    const seconds = Number(match![1]);
    expect(seconds).toBeLessThanOrEqual(HOBBY_MAX_SECONDS);
    expect(seconds * 1_000).toBeGreaterThan(PAYROLL_TRANSACTION.timeout + PAYROLL_TRANSACTION.maxWait);
  });
});

describe("PAYROLL_TRANSACTION", () => {
  it("is shorter than the old 60 s now that calculate writes in batches, but above Prisma's 5 s default", () => {
    expect(PAYROLL_TRANSACTION.timeout).toBeLessThan(60_000);
    expect(PAYROLL_TRANSACTION.timeout).toBeGreaterThan(5_000);
  });
});
