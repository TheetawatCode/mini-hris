/**
 * Regression (PR #14): after reset-demo every leave type looked inactive, so the leave form had nothing to
 * pick and nobody could request leave. Starts from a fresh reset (the same code as `pnpm db:reset-demo`).
 */
import { expect, test } from "@playwright/test";
import { resetE2eDatabase } from "./global-setup";
import { checkA11y, demoLogin } from "./helpers";

test.beforeAll(() => resetE2eDatabase());

test("after reset-demo the employee can pick all 4 leave types, and HR sees them active", async ({ page }) => {
  await demoLogin(page, "พนักงาน");
  await page.goto("/leave/new");
  const type = page.getByRole("form", { name: "แบบฟอร์มใบลา" }).getByLabel("ประเภทการลา");
  // The first option is the "เลือกประเภทการลา" prompt.
  await expect(type.locator("option:not([value=''])")).toHaveText([/^ลาพักร้อน/, /^ลาป่วย/, /^ลากิจ/, /^ลาไม่รับค่าจ้าง/]);
  await checkA11y(page);

  await page.context().clearCookies();
  await demoLogin(page, "HR");
  await page.goto("/hr/settings");
  await expect(page.getByTestId("leave-type-row").locator("td:nth-child(6)")).toHaveText(["ใช้งาน", "ใช้งาน", "ใช้งาน", "ใช้งาน"]);
});
