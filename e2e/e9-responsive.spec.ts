/**
 * TEST_PLAN §5 E9: at 390px the sidebar is a drawer, and the employee pages and the leave form work.
 * Also covers the icon-only sidebar between 768px and 1023px.
 */
import { expect, type Page, test } from "@playwright/test";
import { DEMO_ACCOUNTS } from "../src/server/auth/demo";
import { deleteLeaveOf } from "./db";
import { checkA11y, demoLogin } from "./helpers";

const noPageScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("E9 mobile 390px: the sidebar is a drawer and employee pages fit", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await demoLogin(page, "HR");
  await expect(page.locator("aside")).toBeHidden();

  await page.getByRole("button", { name: "เปิดเมนู" }).click();
  const drawer = page.getByRole("dialog", { name: "เมนู" });
  await expect(drawer).toBeVisible();
  await checkA11y(page);

  await drawer.getByRole("link", { name: "พนักงาน", exact: true }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "พนักงาน" })).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
  expect(await noPageScroll(page)).toBe(true);
  await checkA11y(page);

  await page.getByRole("link", { name: "เพิ่มพนักงาน" }).click();
  await expect(page.getByRole("form", { name: "ข้อมูลพนักงาน" })).toBeVisible();
  expect(await noPageScroll(page)).toBe(true);
  await checkA11y(page);
});

test("E9 mobile 390px: the leave form fits and works", async ({ page }) => {
  await deleteLeaveOf(DEMO_ACCOUNTS.HR);
  await page.setViewportSize({ width: 390, height: 844 });
  await demoLogin(page, "HR");
  await expect(page.getByTestId("demo-date")).toBeVisible();

  await page.getByRole("button", { name: "เปิดเมนู" }).click();
  await page.getByRole("dialog", { name: "เมนู" }).getByRole("link", { name: "ใบลาของฉัน" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "ใบลาของฉัน" })).toBeVisible();
  expect(await noPageScroll(page)).toBe(true);
  await checkA11y(page);

  await page.getByRole("link", { name: "ยื่นใบลา", exact: true }).click();
  const form = page.getByRole("form", { name: "แบบฟอร์มใบลา" });
  await form.getByLabel("ประเภทการลา").selectOption({ label: "ลากิจ (คงเหลือ 3 วัน)" });
  await form.getByLabel("วันเริ่มลา").fill("2027-02-03");
  await form.getByLabel("วันสิ้นสุด").fill("2027-02-04");
  await form.getByLabel("ช่วงเวลาวันสุดท้าย").selectOption({ label: "ครึ่งเช้า (กลับมาทำงานช่วงบ่าย)" });
  await expect(page.getByTestId("preview-days")).toHaveText("1.5 วัน");
  await form.getByLabel("เหตุผลการลา").fill("ติดต่อราชการ");
  expect(await noPageScroll(page)).toBe(true);
  await checkA11y(page);

  await form.getByRole("button", { name: "บันทึกร่าง" }).click();
  await expect(page.getByText("บันทึกฉบับร่างแล้ว ยังไม่ได้ยื่น")).toBeVisible();
  await expect(page.getByTestId("leave-row").filter({ hasText: "ฉบับร่าง" })).toBeVisible();
});

test("the sidebar is 248px on desktop and 72px icons below 1024px", async ({ page }) => {
  await demoLogin(page, "HR");
  const sidebar = page.locator("aside");
  const width = async () => (await sidebar.boundingBox())?.width;

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(width).toBe(248);
  await page.setViewportSize({ width: 900, height: 800 });
  await expect.poll(width).toBe(72);
  await expect(sidebar.getByRole("link", { name: "พนักงาน", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "เปิดเมนู" })).toBeHidden();
  await checkA11y(page);
});
