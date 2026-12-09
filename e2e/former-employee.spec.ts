/**
 * Regression: someone whose employment has ended, still holding a session cookie, was bounced between
 * "/" and "/login" forever. They must land on the login page.
 */
import { expect, test } from "@playwright/test";
import { checkA11y, demoLogin, fillDate, passwordLogin } from "./helpers";

test("a former employee with a live session lands on /login, without a redirect loop", async ({ page, browser }) => {
  await passwordLogin(page, "chanphen.t@example.com");

  const hrContext = await browser.newContext();
  const hr = await hrContext.newPage();
  await demoLogin(hr, "HR");
  await hr.goto("/hr/employees?q=chanphen");
  await hr.getByRole("link", { name: /จันทร์เพ็ญ/ }).click();
  await hr.getByRole("button", { name: "บันทึกการพ้นสภาพ" }).click();
  const dialog = hr.getByRole("dialog");
  await fillDate(dialog, "วันสุดท้ายของการทำงาน", "2026-12-14");
  await dialog.getByRole("button", { name: "ยืนยัน" }).click();
  await expect(hr.getByText("พ้นสภาพแล้ว", { exact: true })).toBeVisible();
  await hrContext.close();

  // The cookie is still there; a loop would make goto() fail with ERR_TOO_MANY_REDIRECTS.
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "เข้าสู่ระบบ" })).toBeVisible();
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "เข้าใช้เป็นพนักงาน" })).toBeVisible(); // demo mode: no password form
  await checkA11y(page);
});
