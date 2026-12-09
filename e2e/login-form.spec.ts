/**
 * The email/password form, on the second server (DEMO_MODE off, playwright.config.ts): Thai messages
 * from Zod instead of the browser's, and no demo buttons.
 */
import { expect, test } from "@playwright/test";
import { checkA11y } from "./helpers";

test("without DEMO_MODE there is the form and no demo buttons", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("form", { name: "เข้าสู่ระบบด้วยอีเมล" })).toBeVisible();
  await expect(page.getByRole("button", { name: /เข้าใช้เป็น/ })).toHaveCount(0);
  await expect(page.getByText("ระบบสาธิต ใช้ข้อมูลสมมติ ไม่ใช่คำแนะนำทางภาษีหรือกฎหมาย")).toBeVisible();
  await checkA11y(page);
});

test("an empty form gets Thai messages, not the browser's, and focus goes to the first field", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  const email = page.getByLabel("อีเมล", { exact: true });
  const password = page.getByLabel("รหัสผ่าน", { exact: true });
  await expect(page.getByText("กรุณากรอกอีเมล")).toBeVisible();
  await expect(page.getByText("กรุณากรอกรหัสผ่าน")).toBeVisible();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(email).toBeFocused();
  // No native bubble: the browser's own validation message is empty.
  expect(await email.evaluate((input: HTMLInputElement) => input.validationMessage)).toBe("");
  await checkA11y(page);
});

test("a malformed email is named, and what was typed stays", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("อีเมล", { exact: true }).fill("ไม่ใช่อีเมล");
  await page.getByLabel("รหัสผ่าน", { exact: true }).fill("something");
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect(page.getByText("รูปแบบอีเมลไม่ถูกต้อง")).toBeVisible();
  await expect(page.getByText("กรุณากรอกรหัสผ่าน")).toHaveCount(0);
  await expect(page.getByLabel("อีเมล", { exact: true })).toHaveValue("ไม่ใช่อีเมล");
  await checkA11y(page);
});

test("a wrong password is refused without saying which part was wrong", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("อีเมล", { exact: true }).fill("pimchanok.w@example.com");
  await page.getByLabel("รหัสผ่าน", { exact: true }).fill("definitely-not-the-password");
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" })).toBeVisible();
  await expect(page.getByLabel("อีเมล", { exact: true })).toHaveValue("pimchanok.w@example.com");
  await checkA11y(page);
});
