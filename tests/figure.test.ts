import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Figure, LeaveDays } from "@/components/figure";
import { formatDaysNumber, formatLeaveDays } from "@/components/format";

describe("LeaveDays / Figure", () => {
  it("sets the figure in mono and the unit in sans, with one space between", () => {
    const markup = renderToStaticMarkup(createElement(LeaveDays, { days: "6.0" }));
    expect(markup).toBe('<span class="font-mono">6</span><span class="font-sans"> วัน</span>');
  });

  it("keeps half days", () => {
    expect(renderToStaticMarkup(createElement(LeaveDays, { days: "8.5" }))).toContain(">8.5</span>");
  });

  it("takes a number, for entitlements stored as integers", () => {
    expect(renderToStaticMarkup(createElement(LeaveDays, { days: 6 }))).toContain(">6</span>");
  });

  it("any unit works the same way", () => {
    expect(renderToStaticMarkup(createElement(Figure, { value: 6, unit: "เดือน" }))).toBe(
      '<span class="font-mono">6</span><span class="font-sans"> เดือน</span>',
    );
  });

  it("the plain-text helpers agree with it", () => {
    expect(formatDaysNumber("2.0")).toBe("2");
    expect(formatDaysNumber("2.5")).toBe("2.5");
    expect(formatLeaveDays("2.0")).toBe("2 วัน");
  });
});

/** A figure and its unit in one mono string gives a mono-width space ("6  วัน"): units go through <Figure>. */
describe("no figure + unit written as one string in the pages", () => {
  const files = readdirSync("app", { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx"))
    .map((file) => join("app", file));

  it.each(files)("%s", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source).not.toMatch(/(?<!\$)\{formatLeaveDays\(/);
    expect(source).not.toMatch(/\}\s+(วัน|เดือน)(\s|<|`|")/);
  });
});
