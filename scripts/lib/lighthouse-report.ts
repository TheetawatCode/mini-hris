/** Pure helpers for `pnpm lighthouse`: which pages, how scores are read, and the Markdown table. */

export const CATEGORIES = ["performance", "accessibility", "best-practices", "seo"] as const;
export type Category = (typeof CATEGORIES)[number];
export const TARGET = 90;

export type Device = "mobile" | "desktop";
export const DEVICES: Device[] = ["mobile", "desktop"];

/** `auth: false` pages are measured signed out; the rest as the demo HR user. `path` may be resolved at run time. */
export type PageSpec = { name: string; path: string | "payslip"; auth: boolean };
export const PAGES: PageSpec[] = [
  { name: "/login", path: "/login", auth: false },
  { name: "แดชบอร์ด /", path: "/", auth: true },
  { name: "/leave/new", path: "/leave/new", auth: true },
  { name: "สลิป /payslips/[id]", path: "payslip", auth: true },
  { name: "/hr/payroll", path: "/hr/payroll", auth: true },
];

export type Scores = Record<Category, number>;
export type Measurement = { page: string; device: Device; scores: Scores };

type LhrCategories = Record<string, { score: number | null } | undefined>;

/** Lighthouse reports 0..1 (or null when a category failed to run); the table uses 0..100. */
export function scoresFrom(categories: LhrCategories): Scores {
  const out = {} as Scores;
  for (const key of CATEGORIES) {
    const score = categories[key]?.score;
    if (score === null || score === undefined) throw new Error(`Lighthouse gave no score for "${key}"`);
    out[key] = Math.round(score * 100);
  }
  return out;
}

export const meetsTarget = (scores: Scores) => CATEGORIES.every((key) => scores[key] >= TARGET);

export function failures(measurements: Measurement[]) {
  return measurements.filter((m) => !meetsTarget(m.scores));
}

const HEADER = "| หน้า | อุปกรณ์ | Performance | Accessibility | Best Practices | SEO |\n| --- | --- | ---: | ---: | ---: | ---: |";

export function renderTable(measurements: Measurement[]): string {
  const rows = measurements.map((m) => {
    const cells = CATEGORIES.map((key) => (m.scores[key] >= TARGET ? String(m.scores[key]) : `**${m.scores[key]}**`));
    return `| ${m.page} | ${m.device} | ${cells.join(" | ")} |`;
  });
  return [HEADER, ...rows].join("\n");
}

/** Before → after table: a cell reads "81 → 96". Both sets must cover the same page and device. */
export function renderComparison(before: Measurement[], after: Measurement[]): string {
  const key = (m: Measurement) => `${m.page}|${m.device}`;
  const beforeByKey = new Map(before.map((m) => [key(m), m]));
  const rows = after.map((m) => {
    const old = beforeByKey.get(key(m));
    if (!old) throw new Error(`No "before" measurement for ${m.page} (${m.device})`);
    const cells = CATEGORIES.map((c) => {
      const to = m.scores[c] >= TARGET ? String(m.scores[c]) : `**${m.scores[c]}**`;
      return old.scores[c] === m.scores[c] ? to : `${old.scores[c]} → ${to}`;
    });
    return `| ${m.page} | ${m.device} | ${cells.join(" | ")} |`;
  });
  return [HEADER, ...rows].join("\n");
}
