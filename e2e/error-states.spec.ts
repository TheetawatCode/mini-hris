/** TEST_PLAN §5 E7: a page that fails shows the error state with a retry that works, and passes axe. */
import { expect, test } from "@playwright/test";
import { checkA11y, demoLogin } from "./helpers";

const PAGES = [
  { fault: "dashboard", path: "/", recovered: "summary-payday" },
  { fault: "calendar", path: "/calendar", recovered: null },
  { fault: "audit", path: "/hr/audit", recovered: null },
  { fault: "settings", path: "/hr/settings", recovered: null },
] as const;

for (const { fault, path, recovered } of PAGES) {
  test(`error state of ${path}`, async ({ page, context, baseURL }) => {
    await demoLogin(page, "HR");
    await context.addCookies([{ name: "e2e-fault", value: fault, url: baseURL! }]);
    await page.goto(path);

    // Next.js adds its own role="alert" route announcer, so pick ours by its text.
    const alert = page.getByRole("alert").filter({ hasText: "โหลดข้อมูลไม่สำเร็จ" });
    await expect(alert.getByRole("heading", { name: "โหลดข้อมูลไม่สำเร็จ" })).toBeVisible();
    await expect(page.getByRole("button", { name: "ลองใหม่" })).toBeVisible();
    // The shell stays usable around the error.
    await expect(page.getByRole("navigation", { name: "เมนูหลัก" })).toBeVisible();
    await checkA11y(page);

    await context.clearCookies({ name: "e2e-fault" });
    await page.getByRole("button", { name: "ลองใหม่" }).click();
    await expect(alert).toHaveCount(0);
    if (recovered) await expect(page.getByTestId(recovered)).toBeVisible();
    await checkA11y(page);
  });
}
