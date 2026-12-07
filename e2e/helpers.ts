import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** No serious or critical accessibility violations (TEST_PLAN §1). */
export async function checkA11y(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const blocking = violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => ({ id: violation.id, targets: violation.nodes.map((node) => node.target.join(" ")) }));
  expect(blocking).toEqual([]);
}

export async function demoLogin(page: Page, role: "พนักงาน" | "หัวหน้า" | "HR") {
  await page.goto("/login");
  await page.getByRole("button", { name: `เข้าใช้เป็น${role === "HR" ? " " : ""}${role}` }).click();
  await expect(page.getByRole("heading", { level: 1, name: "หน้าแรก" })).toBeVisible();
}
