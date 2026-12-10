/**
 * GitHub Actions workflows (M7b). No YAML parser in the stack, so these read the text: enough to keep
 * the nightly reset's guard rails and the action versions from drifting back.
 */
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DIR = ".github/workflows";
const workflows = readdirSync(DIR)
  .filter((name) => name.endsWith(".yml"))
  .map((name) => ({ name, text: readFileSync(`${DIR}/${name}`, "utf8") }));

/** Actions whose listed major runs on Node 20 (GitHub warns, then drops it); `uses:` must name a newer one. */
const NODE20_MAJORS = ["pnpm/action-setup@v4", "pnpm/action-setup@v5", "actions/upload-artifact@v4", "actions/upload-artifact@v5"];

describe.each(workflows)("$name", ({ text }) => {
  it("uses no Node 20 action", () => {
    const used = [...text.matchAll(/uses:\s*(\S+)/g)].map((match) => match[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const action of used) expect(NODE20_MAJORS).not.toContain(action);
  });

  it("sets pnpm/action-setup to v6", () => {
    expect(text).toContain("uses: pnpm/action-setup@v6");
  });

  it("never prints a secret", () => {
    for (const line of text.split("\n").filter((line) => /\becho\b/.test(line))) {
      expect(line).not.toMatch(/secrets\.|\$\{?(DATABASE_URL|SEED_USER_PASSWORD|AUTH_SECRET)\b/);
    }
  });
});

describe("reset-demo.yml", () => {
  const text = readFileSync(`${DIR}/reset-demo.yml`, "utf8");

  it("runs every night at 02:17 Bangkok time, written in UTC, off the busy top of the hour", () => {
    const cron = /cron:\s*"([^"]+)"/.exec(text)?.[1];
    expect(cron).toBeDefined();
    const [minute, hour, dayOfMonth, month, dayOfWeek] = cron!.split(" ");
    expect([dayOfMonth, month, dayOfWeek]).toEqual(["*", "*", "*"]);
    const fired = new Date(Date.UTC(2026, 11, 9, Number(hour), Number(minute)));
    const bangkok = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    expect(bangkok.format(fired)).toBe("02:17");
    expect(minute).not.toBe("0");
  });

  it("can still be started by hand", () => {
    expect(text).toMatch(/^\s+workflow_dispatch:/m);
  });

  it("has a time limit and never runs two resets at once", () => {
    expect(text).toMatch(/^\s+timeout-minutes: \d+$/m);
    expect(text).toMatch(/concurrency:\s*\n\s+group: reset-demo\s*\n\s+cancel-in-progress: false/);
  });

  it("fails on a missing SEED_USER_PASSWORD or DATABASE_URL before anything else runs", () => {
    const steps = text.slice(text.indexOf("steps:"));
    const check = steps.indexOf("name: Check secrets");
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(steps.indexOf("uses: actions/checkout"));
    expect(steps).toContain("secrets.SEED_USER_PASSWORD != ''");
    expect(steps).toContain("secrets.DATABASE_URL != ''");
    expect(steps.slice(check, steps.indexOf("uses: actions/checkout"))).toContain("exit 1");
  });

  it("migrates, then resets, against main only", () => {
    expect(text).toContain("if: github.ref == 'refs/heads/main'");
    expect(text.indexOf("run: pnpm db:deploy")).toBeLessThan(text.indexOf("run: pnpm db:reset-demo"));
  });
});
