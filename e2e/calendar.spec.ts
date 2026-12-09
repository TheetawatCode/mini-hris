/** The team calendar (SPEC §3.2): who each role sees, and whether they see the leave type. */
import { expect, test } from "@playwright/test";
import { putLeave, removeLeave } from "./db";
import { checkA11y, demoLogin } from "./helpers";

// A month nothing else touches. 9 Mar 2570 is a Tuesday.
const ROWS = [
  { id: "e2e-cal-sales", code: "EMP009", type: "PERSONAL", date: "2027-03-09", status: "APPROVED" },
  { id: "e2e-cal-tech", code: "EMP010", type: "SICK", date: "2027-03-09", status: "APPROVED" },
  { id: "e2e-cal-own", code: "EMP007", type: "VACATION", date: "2027-03-11", status: "APPROVED" },
  { id: "e2e-cal-hr-dept", code: "EMP014", type: "VACATION", date: "2027-03-10", status: "PENDING" },
] as const;

test.beforeAll(() => putLeave([...ROWS]));
test.afterAll(async () => {
  await removeLeave(ROWS.map((row) => row.id));
});

const ROLES = [
  // The demo employee and manager are both in sales.
  { role: "พนักงาน", sees: ["จันทร์เพ็ญ", "พิมพ์ชนก"], hidden: ["ภาณุวัฒน์", "ประเสริฐ"], types: false },
  { role: "หัวหน้า", sees: ["จันทร์เพ็ญ", "พิมพ์ชนก"], hidden: ["ภาณุวัฒน์", "ประเสริฐ"], types: true },
  { role: "HR", sees: ["จันทร์เพ็ญ", "พิมพ์ชนก", "ภาณุวัฒน์", "ประเสริฐ"], hidden: [], types: true },
] as const;

for (const { role, sees, hidden, types } of ROLES) {
  test(`calendar ${role}: sees the right people and ${types ? "leave types" : 'only "ลา" for others'}`, async ({ page }) => {
    await demoLogin(page, role);
    await page.goto("/calendar?month=2027-03");
    await expect(page.getByRole("heading", { name: "มีนาคม 2570" })).toBeVisible();
    const table = page.getByRole("table");
    for (const name of sees) await expect(table.getByText(name)).toBeVisible();
    for (const name of hidden) await expect(page.getByText(name)).toHaveCount(0);

    const entry = table.getByTestId("calendar-entry").filter({ hasText: "จันทร์เพ็ญ" });
    await expect(entry).toContainText("อนุมัติแล้ว");
    await expect(entry.getByText(types ? "ลากิจ" : "ลา", { exact: true })).toBeVisible();
    // Everyone sees the type of their own leave; it is the only one an employee gets.
    const own = table.getByTestId("calendar-entry").filter({ hasText: "พิมพ์ชนก" });
    await expect(own.getByText("ลาพักร้อน", { exact: true })).toBeVisible();
    if (!types) {
      // Not merely hidden: other people's types are never sent to an employee's browser.
      expect(await page.content()).not.toContain("ลากิจ");
    }
    if (role === "HR") {
      await expect(table.getByTestId("calendar-entry").filter({ hasText: "ประเสริฐ" })).toContainText("รออนุมัติ");
    }
    await checkA11y(page);
  });
}

test("calendar: months move with the keyboard, holidays show, empty month says so", async ({ page }) => {
  await demoLogin(page, "พนักงาน");
  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "ธันวาคม 2569" })).toBeVisible();
  await expect(page.locator('td[data-date="2026-12-10"]')).toContainText("วันรัฐธรรมนูญ");
  await expect(page.locator('td[data-date="2026-12-15"]')).toHaveAttribute("aria-current", "date");

  await page.getByRole("link", { name: "เดือนถัดไป" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "มกราคม 2570" })).toBeVisible();
  await page.getByRole("link", { name: "เดือนก่อน" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "ธันวาคม 2569" })).toBeVisible();

  await page.goto("/calendar?month=2027-06");
  await expect(page.getByRole("heading", { name: "เดือนนี้ยังไม่มีวันลา" })).toBeVisible();
  await checkA11y(page);
});

test("calendar at 390px is a list, not a table", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await demoLogin(page, "HR");
  await page.goto("/calendar?month=2027-03");
  await expect(page.getByRole("table")).toBeHidden();
  const list = page.getByRole("list", { name: "วันลาและวันหยุดเดือนมีนาคม 2570" });
  await expect(list.locator('li[data-date="2027-03-09"]')).toContainText("จันทร์เพ็ญ");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await checkA11y(page);
});
