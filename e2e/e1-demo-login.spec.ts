/** TEST_PLAN §5 E1: demo login per role, menu per role, /hr/* is 403 for non-HR. */
import { expect, test } from "@playwright/test";
import { checkA11y, demoLogin } from "./helpers";

const ROLES = [
  { role: "พนักงาน", approvals: false, hr: false },
  { role: "หัวหน้า", approvals: true, hr: false },
  { role: "HR", approvals: true, hr: true },
] as const;

for (const { role, approvals, hr } of ROLES) {
  test(`E1 ${role}: sees the menu for their role`, async ({ page }) => {
    await page.goto("/login");
    await checkA11y(page);
    await demoLogin(page, role);

    const menu = page.getByRole("navigation", { name: "เมนูหลัก" });
    await expect(menu.getByText("ใบลาของฉัน")).toBeVisible();
    await expect(menu.getByText("อนุมัติใบลา")).toHaveCount(approvals ? 1 : 0);
    await expect(menu.getByText("HR", { exact: true })).toHaveCount(hr ? 1 : 0);
    await expect(menu.getByRole("link", { name: "พนักงาน", exact: true })).toHaveCount(hr ? 1 : 0);
    await checkA11y(page);

    for (const path of ["/hr/employees", "/hr/employees/new", "/hr/payroll"]) {
      const response = await page.goto(path);
      if (!hr) {
        expect(response?.status(), path).toBe(403);
        await expect(page.getByRole("heading", { name: /403/ })).toBeVisible();
        await checkA11y(page);
      } else {
        expect(response?.status(), path).toBe(path === "/hr/payroll" ? 404 : 200);
      }
    }

    await page.goto("/");
    await page.getByRole("button", { name: /บทบาท|สุนิสา|ธนพล|พิมพ์ชนก/ }).click();
    await checkA11y(page);
    await page.getByRole("button", { name: "ออกจากระบบ" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
}
