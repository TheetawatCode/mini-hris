import { describe, expect, it } from "vitest";
import {
  PAGES,
  TARGET,
  failures,
  meetsTarget,
  renderComparison,
  renderTable,
  scoresFrom,
  type Measurement,
} from "../scripts/lib/lighthouse-report";

const all = (n: number) => ({ performance: n, accessibility: n, "best-practices": n, seo: n });
const lhr = (n: number) => ({
  performance: { score: n },
  accessibility: { score: n },
  "best-practices": { score: n },
  seo: { score: n },
});

describe("scoresFrom", () => {
  it("turns 0..1 into whole 0..100 without bumping a near miss over the target", () => {
    expect(scoresFrom(lhr(0.894))).toEqual(all(89));
    expect(scoresFrom(lhr(0.9))).toEqual(all(90));
    expect(scoresFrom(lhr(1))).toEqual(all(100));
  });

  it("fails loudly when a category has no score or is missing", () => {
    expect(() => scoresFrom({ ...lhr(1), seo: { score: null } })).toThrow(/seo/);
    expect(() => scoresFrom({ performance: { score: 1 } })).toThrow(/accessibility/);
  });
});

describe("target", () => {
  it("is 90 and inclusive", () => {
    expect(TARGET).toBe(90);
    expect(meetsTarget(all(90))).toBe(true);
    expect(meetsTarget({ ...all(100), seo: 89 })).toBe(false);
  });

  it("lists only the measurements under it", () => {
    const ok: Measurement = { page: "/a", device: "mobile", scores: all(95) };
    const bad: Measurement = { page: "/b", device: "desktop", scores: { ...all(95), performance: 70 } };
    expect(failures([ok, bad])).toEqual([bad]);
  });
});

describe("pages", () => {
  it("cover the five pages in the brief; only /login is measured signed out", () => {
    expect(PAGES.map((p) => p.path)).toEqual(["/login", "/", "/leave/new", "payslip", "/hr/payroll"]);
    expect(PAGES.filter((p) => !p.auth).map((p) => p.path)).toEqual(["/login"]);
  });
});

describe("tables", () => {
  const before: Measurement[] = [{ page: "/a", device: "mobile", scores: { ...all(100), performance: 72 } }];
  const after: Measurement[] = [{ page: "/a", device: "mobile", scores: { ...all(100), performance: 96, seo: 88 } }];

  it("renders one row per measurement and bolds scores under 90", () => {
    const table = renderTable(after);
    expect(table.split("\n")).toHaveLength(3);
    expect(table).toContain("| /a | mobile | 96 | 100 | 100 | **88** |");
  });

  it("shows before → after only where a score changed", () => {
    expect(renderComparison(before, after)).toContain("| /a | mobile | 72 → 96 | 100 | 100 | 100 → **88** |");
  });

  it("refuses a comparison without a matching before row", () => {
    expect(() => renderComparison([], after)).toThrow(/No "before"/);
  });
});
