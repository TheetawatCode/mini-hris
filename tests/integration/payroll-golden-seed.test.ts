/**
 * The seeded year matches docs/payroll-golden.json to the satang (TEST_PLAN §4, SPEC §1 goal 2):
 * Jan–Nov 2569 as the seed closed them, December calculated here through the same service (E5's run).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadActor } from "@/server/auth/actor";
import { approveRun, calculateRun, createNextRun, lockPayrollRun } from "@/server/services/payroll";
import { SEED_HR, SEED_PAYROLL, seedDatabase } from "../../prisma/seed";
import { day } from "./factories";
import { db, setupTestDb } from "./db";

setupTestDb();

type GoldenMonth = { month: number; grossAfterUnpaid: string; sso: string; wht: string; net: string };
const golden: { cases: Record<string, { annualTax: string; months: GoldenMonth[] }> } = JSON.parse(
  readFileSync(new URL("../../docs/payroll-golden.json", import.meta.url), "utf8"),
);

/** "38460.41" → 3846041, digit by digit (no float). */
const satang = (baht: string) => {
  const [whole = "0", fraction = ""] = baht.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
};

/** Seed employee → the golden case with the same salary history and unpaid leave. */
const MATCHES: [code: string, golden: string][] = [
  ["EMP008", "flat-15000"],
  ["EMP007", "flat-30000"],
  ["EMP010", "flat-50000"],
  ["EMP002", "flat-120000"],
  ["EMP006", "raise-30000-to-40000-july"],
  ["EMP009", "unpaid-2-days-march-30000"],
];

const actorFor = async (code: string) => {
  const user = await db.user.findFirstOrThrow({ where: { employee: { code } } });
  return (await loadActor(db, user.id, day("2026-12-15")))!;
};

describe("seeded payroll year vs golden cases", () => {
  it("Jan–Nov are LOCKED, December has no run, and every month matches the golden figures", async () => {
    await seedDatabase(db, { password: "seed-test-password" });

    const runs = await db.payrollRun.findMany({ orderBy: { month: "asc" } });
    expect(runs.map((run) => [run.year, run.month, run.status])).toEqual(
      Array.from({ length: SEED_PAYROLL.lastLockedMonth }, (_, i) => [2026, i + 1, "LOCKED"]),
    );
    for (const run of runs) {
      const calculator = await actorFor(SEED_HR.calculator);
      const approver = await actorFor(SEED_HR.approver);
      expect(run).toMatchObject({ calculatedById: calculator.userId, approvedById: approver.userId });
    }

    // December, as E5 does it.
    const dec = await createNextRun(db, await actorFor(SEED_HR.calculator), day("2026-12-15"));
    expect(dec).toMatchObject({ year: 2026, month: 12 });
    await calculateRun(db, await actorFor(SEED_HR.calculator), dec.id);
    await approveRun(db, await actorFor(SEED_HR.approver), dec.id);
    await lockPayrollRun(db, await actorFor(SEED_HR.approver), dec.id);

    for (const [code, name] of MATCHES) {
      const expected = golden.cases[name]!;
      const slips = await db.payslip.findMany({
        where: { employee: { code } },
        include: { run: { select: { month: true } } },
        orderBy: { run: { month: "asc" } },
      });
      const actual = slips.map((slip) => ({ month: slip.run.month, gross: slip.grossSatang, sso: slip.ssoSatang, wht: slip.whtSatang, net: slip.netSatang }));
      const wanted = expected.months.map((m) => ({ month: m.month, gross: satang(m.grossAfterUnpaid), sso: satang(m.sso), wht: satang(m.wht), net: satang(m.net) }));
      expect(actual, `${code} vs ${name}`).toEqual(wanted);
      expect(slips.reduce((sum, slip) => sum + slip.whtSatang, 0), `${code} Σwht`).toBe(satang(expected.annualTax));
    }
  });
});
