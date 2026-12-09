import { describe, expect, it } from "vitest";
import { showsPageDemoNote } from "@/components/navigation";

describe("showsPageDemoNote", () => {
  it("is off on a payslip, which carries the note inside the sheet", () => {
    expect(showsPageDemoNote("/payslips/abc123")).toBe(false);
    expect(showsPageDemoNote("/payslips/abc123/")).toBe(false);
  });

  it("is on everywhere else, including the payslip list", () => {
    for (const path of ["/", "/leave", "/payslips", "/hr/payroll", "/hr/payroll/abc123"]) {
      expect(showsPageDemoNote(path), path).toBe(true);
    }
  });
});
