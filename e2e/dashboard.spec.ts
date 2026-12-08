/** The dashboard (SPEC §3.4). Business today is DEMO_TODAY = 2026-12-15. */
import { expect, test } from "@playwright/test";
import { checkA11y, demoLogin } from "./helpers";

const noPageScroll = () => document.documentElement.scrollWidth <= document.documentElement.clientWidth;

for (const { role, decides } of [
  { role: "พนักงาน", decides: false },
  { role: "หัวหน้า", decides: true },
  { role: "HR", decides: true },
] as const) {
  test(`dashboard ${role}: summary strip for the role`, async ({ page }) => {
    await demoLogin(page, role);
    await expect(page.getByTestId("summary-approvals")).toHaveCount(decides ? 1 : 0);
    await expect(page.getByRole("heading", { name: "รายการรออนุมัติ" })).toHaveCount(decides ? 1 : 0);
    await expect(page.getByTestId("summary-on-leave")).toContainText("คน");
    // 31 Dec is a holiday, so December's payday is the 30th.
    await expect(page.getByTestId("summary-payday")).toContainText("30 ธ.ค. 2569");
    await expect(page.getByTestId("summary-vacation")).toContainText("วัน");
    await expect(page.getByTestId("dashboard-payslip")).toContainText("พฤศจิกายน 2569");
    await checkA11y(page);

    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(noPageScroll)).toBe(true);
    await checkA11y(page);
  });
}
