/** M7c: favicon, robots.txt and the proxy matcher that must let both through signed out. */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import robots from "../app/robots";

const matcher = () => {
  const source = /matcher:\s*\["(.+)"\]/.exec(readFileSync("proxy.ts", "utf8"))?.[1];
  if (!source) throw new Error("matcher not found in proxy.ts");
  return new RegExp(`^${source.replaceAll("\\\\", "\\")}$`);
};

describe("proxy matcher", () => {
  it("skips robots.txt, the favicon and static assets so crawlers and browsers are not sent to /login", () => {
    for (const path of ["/robots.txt", "/favicon.ico", "/icon.svg", "/_next/static/a.js"]) {
      expect(matcher().test(path), path).toBe(false);
    }
  });

  it("still guards the app pages", () => {
    for (const path of ["/", "/leave/new", "/hr/payroll", "/payslips/abc"]) expect(matcher().test(path), path).toBe(true);
  });
});

describe("robots", () => {
  it("allows everything: a Disallow would fail Lighthouse's is-crawlable on every page", () => {
    expect(robots().rules).toEqual({ userAgent: "*", allow: "/" });
  });
});

describe("favicon", () => {
  it("is an SVG icon in app/", () => {
    expect(existsSync("app/icon.svg")).toBe(true);
    expect(readFileSync("app/icon.svg", "utf8")).toContain("<svg");
  });
});
