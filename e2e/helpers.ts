import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";
import { e2eSeedPassword } from "./database-url";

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

/**
 * Signs in with a seed account's password without the form: DEMO_MODE (which the e2e server runs in)
 * hides the email/password form, but the Auth.js endpoint the form posts to still works.
 */
export async function passwordLogin(page: Page, email: string) {
  const { csrfToken } = (await (await page.request.get("/api/auth/csrf")).json()) as { csrfToken: string };
  const response = await page.request.post("/api/auth/callback/password", {
    form: { csrfToken, email, password: e2eSeedPassword() },
    maxRedirects: 0,
  });
  expect(response.status(), "Auth.js answers a good sign-in with a redirect").toBe(302);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "หน้าแรก" })).toBeVisible();
}

/** The parts of a Buddhist Era date picker (src/components/date-input.tsx), found by its field label. */
export function datePicker(scope: Page | Locator, label: string) {
  const day = scope.getByLabel(label, { exact: true });
  const group = day.locator("xpath=ancestor::*[@role='group'][1]");
  return {
    day,
    month: group.getByLabel("เดือน", { exact: true }),
    year: group.getByLabel("ปี พ.ศ.", { exact: true }),
    /** The hidden input the form submits: an ISO day. */
    value: group.locator("input[type=hidden]"),
  };
}

/** Picks an ISO day ("2026-12-15") in a date picker the way a person does: day, month, then the พ.ศ. year. */
export async function fillDate(scope: Page | Locator, label: string, iso: string) {
  const [year = 0, month = 0, day = 0] = iso.split("-").map(Number);
  const picker = datePicker(scope, label);
  await picker.day.selectOption(String(day));
  await picker.month.selectOption(String(month));
  await picker.year.fill(String(year + 543));
}

export async function expectDate(scope: Page | Locator, label: string, iso: string) {
  await expect(datePicker(scope, label).value).toHaveValue(iso);
}
