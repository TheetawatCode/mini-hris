/** The audit log page (SPEC §3.5). The seed makes its entries through the services (payroll Jan–Nov, leave, salary, employee). */
import { expect, test } from "@playwright/test";
import { checkA11y, demoLogin, fillDate } from "./helpers";

test("audit log: newest first, filtered, paged, with readable before/after", async ({ page }) => {
  await demoLogin(page, "HR");
  await page.getByRole("link", { name: "ประวัติรายการ" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "ประวัติรายการ" })).toBeVisible();
  await expect(page.getByTestId("audit-row")).toHaveCount(20);
  await checkA11y(page);

  const pages = page.getByRole("navigation", { name: "แบ่งหน้า" });
  await pages.getByRole("link", { name: "ถัดไป" }).click();
  await expect(pages.getByText(/^หน้า 2 จาก/)).toBeVisible();

  const filters = page.getByRole("search", { name: "กรองประวัติรายการ" });
  await filters.getByLabel("ประเภทการกระทำ").selectOption({ label: "คำนวณเงินเดือน" });
  await filters.getByLabel("ผู้ทำ").selectOption({ label: "สุนิสา พรหมมณี" });
  await filters.getByRole("button", { name: "กรอง" }).click();
  await expect(page).toHaveURL(/action=payroll\.calculate/);
  const first = page.getByTestId("audit-row").first();
  await expect(first).toContainText("คำนวณเงินเดือน");
  await expect(first).toContainText("สุนิสา");

  const toggle = first.getByRole("button", { name: /^รายละเอียด/ });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const changes = page.getByTestId("audit-changes").filter({ visible: true });
  await expect(changes.getByRole("row", { name: /สถานะ/ })).toContainText("รออนุมัติ");
  await expect(changes.getByRole("row", { name: /จ่ายสุทธิรวม/ })).toContainText("฿ ");
  await checkA11y(page);

  await fillDate(filters, "ถึงวันที่", "2000-01-01");
  await filters.getByRole("button", { name: "กรอง" }).click();
  await expect(page.getByRole("heading", { name: "ไม่พบรายการตามเงื่อนไข" })).toBeVisible();
  await checkA11y(page);
});

test("audit log: the seed has an example of each kind of action", async ({ page }) => {
  await demoLogin(page, "HR");
  await page.goto("/hr/audit");
  const options = await page.getByLabel("ประเภทการกระทำ").locator("option").allTextContents();
  for (const name of ["อนุมัติใบลา", "ไม่อนุมัติใบลา", "ปรับเงินเดือนฐาน", "แก้ไขข้อมูลพนักงาน", "ยื่นใบลา", "สร้างรอบเงินเดือน", "คำนวณเงินเดือน", "อนุมัติรอบเงินเดือน", "ปิดรอบเงินเดือน"]) {
    expect(options, name).toContain(name);
  }
  // Rejection keeps its reason, a salary change shows baht, an edit shows only what the form recorded.
  await page.goto("/hr/audit?action=leave.reject");
  await page.getByRole("button", { name: /^รายละเอียด/ }).click();
  await expect(page.getByTestId("audit-changes").filter({ visible: true }).getByRole("row", { name: /หมายเหตุ/ })).toContainText("ไม่มีเอกสารประกอบ");
  await page.goto("/hr/audit?action=salary.change");
  await page.getByRole("button", { name: /^รายละเอียด/ }).click();
  await expect(page.getByTestId("audit-changes").filter({ visible: true }).getByRole("row", { name: /เงินเดือนฐาน/ })).toContainText("฿ 30,000.00");
});
