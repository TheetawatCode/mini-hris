/** The login page in demo mode: only the three demo buttons, and the demo note. */
import { expect, test } from "@playwright/test";
import { checkA11y } from "./helpers";

test("DEMO_MODE shows the three demo buttons and hides the email and password form", async ({ page }) => {
  await page.goto("/login");
  for (const name of ["เข้าใช้เป็นพนักงาน", "เข้าใช้เป็นหัวหน้า", "เข้าใช้เป็น HR"]) {
    await expect(page.getByRole("button", { name })).toBeVisible();
  }
  await expect(page.getByRole("form", { name: "เข้าสู่ระบบด้วยอีเมล" })).toHaveCount(0);
  await expect(page.getByLabel("อีเมล", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("รหัสผ่าน", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true })).toHaveCount(0);
  await expect(page.getByText("ระบบสาธิต ใช้ข้อมูลสมมติ ไม่ใช่คำแนะนำทางภาษีหรือกฎหมาย")).toBeVisible();
  await checkA11y(page);
});
