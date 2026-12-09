import { describe, expect, it } from "vitest";
import { DESKTOP, MOBILE, SHOTS, fileName, filesFor } from "../scripts/lib/screenshot-pages";

describe("screenshot list", () => {
  it("covers the nine pages in the brief", () => {
    expect(SHOTS.map((s) => s.name)).toEqual([
      "login",
      "dashboard-hr",
      "leave-form",
      "leave-approvals",
      "team-calendar",
      "payroll-runs",
      "payslip",
      "settings",
      "audit-log",
    ]);
  });

  it("uses 1280 px desktop and 390 px mobile", () => {
    expect(DESKTOP.width).toBe(1280);
    expect(MOBILE.width).toBe(390);
  });

  it("names files in English, lower-case, unique", () => {
    const files = filesFor(SHOTS);
    expect(new Set(files).size).toBe(files.length);
    for (const file of files) expect(file).toMatch(/^[a-z-]+-(desktop|mobile)\.png$/);
  });

  it("gives every page a desktop shot and mobile only where flagged", () => {
    for (const shot of SHOTS) {
      expect(filesFor([shot])).toContain(fileName(shot, "desktop"));
      expect(filesFor([shot]).includes(fileName(shot, "mobile"))).toBe(shot.mobile);
    }
  });

  it("signs in as the role that may see the page", () => {
    const role = (name: string) => SHOTS.find((s) => s.name === name)?.role;
    expect(role("login")).toBeNull();
    expect(role("leave-approvals")).toBe("หัวหน้า");
    for (const name of ["dashboard-hr", "payroll-runs", "settings", "audit-log"]) expect(role(name)).toBe("HR");
  });
});
