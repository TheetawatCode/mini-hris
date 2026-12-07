/**
 * Regression: someone whose employment has ended, still holding a session cookie, was bounced between
 * "/" and "/login" forever. They must land on the login page.
 */
import { expect, test } from "@playwright/test";
import { e2eSeedPassword } from "./database-url";
import { checkA11y, demoLogin } from "./helpers";

test("a former employee with a live session lands on /login, without a redirect loop", async ({ page, browser }) => {
  await page.goto("/login");
  await page.getByLabel("อีเมล", { exact: true }).fill("chanphen.t@example.com");
  await page.getByLabel("รหัสผ่าน", { exact: true }).fill(e2eSeedPassword());
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "หน้าแรก" })).toBeVisible();

  const hrContext = await browser.newContext();
  const hr = await hrContext.newPage();
  await demoLogin(hr, "HR");
  await hr.goto("/hr/employees?q=chanphen");
  await hr.getByRole("link", { name: /จันทร์เพ็ญ/ }).click();
  await hr.getByRole("button", { name: "บันทึกการพ้นสภาพ" }).click();
  const dialog = hr.getByRole("dialog");
  await dialog.getByLabel("วันสุดท้ายของการทำงาน").fill("2025-01-31");
  await dialog.getByRole("button", { name: "ยืนยัน" }).click();
  await expect(hr.getByText("พ้นสภาพแล้ว", { exact: true })).toBeVisible();
  await hrContext.close();

  // The cookie is still there; a loop would make goto() fail with ERR_TOO_MANY_REDIRECTS.
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "เข้าสู่ระบบ" })).toBeVisible();
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true })).toBeVisible();
  await checkA11y(page);
});
