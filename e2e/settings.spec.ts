/**
 * M6b /hr/settings: HR adds a holiday and the leave form counts it at once; a holiday over approved leave
 * is refused with the request listed; leave type form errors. Business today is 15 Dec 2569.
 * Dates are in May 2570, which no other spec uses.
 */
import { expect, type Page, test } from "@playwright/test";
import { DEMO_ACCOUNTS } from "../src/server/auth/demo";
import { deleteLeaveOf, putLeave, removeHolidays, removeLeave, setLeaveTypeActive } from "./db";
import { checkA11y, datePicker, demoLogin, expectDate, fillDate } from "./helpers";

test.describe.configure({ mode: "serial" });

const HOLIDAY = "2027-05-19"; // Wed
const BLOCKED = "2027-05-25"; // Tue, under approved leave
const LEAVE = [{ id: "e2e-settings-leave", code: "EMP009", type: "PERSONAL", date: BLOCKED, status: "APPROVED" as const }];

async function cleanUp() {
  await removeHolidays([HOLIDAY, BLOCKED]);
  await removeLeave(LEAVE.map((row) => row.id));
  await deleteLeaveOf(DEMO_ACCOUNTS.EMPLOYEE, "VACATION");
  await setLeaveTypeActive("VACATION", true);
}

test.beforeAll(async () => {
  await cleanUp();
  await putLeave(LEAVE);
});

test.afterAll(cleanUp);

async function switchTo(page: Page, role: "พนักงาน" | "HR") {
  await page.context().clearCookies();
  await demoLogin(page, role);
}

/** Working days the leave form shows for vacation, Mon 17 – Fri 21 May 2570. */
async function previewDays(page: Page) {
  await page.goto("/leave/new");
  const form = page.getByRole("form", { name: "แบบฟอร์มใบลา" });
  const type = form.getByLabel("ประเภทการลา");
  const value = await type.locator("option", { hasText: "ลาพักร้อน" }).getAttribute("value");
  await type.selectOption(value!);
  await fillDate(form, "วันเริ่มลา", "2027-05-17");
  await fillDate(form, "วันสิ้นสุด", "2027-05-21");
  return page.getByTestId("preview-days");
}

test("HR adds a holiday; the employee's leave form counts one working day fewer", async ({ page }) => {
  await demoLogin(page, "พนักงาน");
  await expect(await previewDays(page)).toHaveText("5 วัน");

  await switchTo(page, "HR");
  // The menu item is a real link now, with no "coming soon" label.
  const menu = page.getByRole("navigation", { name: "เมนูหลัก" });
  await expect(menu).not.toContainText("เร็ว ๆ นี้");
  await menu.getByRole("link", { name: "ตั้งค่า" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "ตั้งค่า" })).toBeVisible();
  await expect(page.getByTestId("leave-type-row").first()).toBeVisible();
  await checkA11y(page);

  const add = page.getByRole("form", { name: "เพิ่มวันหยุด" });
  await add.getByRole("button", { name: "เพิ่มวันหยุด" }).click();
  await expect(add.getByLabel("วันที่", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(add.getByText("กรุณาเลือกวันที่")).toBeVisible();
  await expect(add.getByText("กรุณากรอกชื่อวันหยุด")).toBeVisible();
  await checkA11y(page);

  await fillDate(add, "วันที่", HOLIDAY);
  await expectDate(add, "วันที่", HOLIDAY);
  await add.getByLabel("ชื่อวันหยุด").fill("วันหยุดพิเศษ (ทดสอบ)");
  await add.getByRole("button", { name: "เพิ่มวันหยุด" }).click();
  await expect(add.getByText("เพิ่มวันหยุดแล้ว")).toBeVisible();

  await page.goto("/hr/settings?year=2027");
  await expect(page.getByRole("heading", { name: "วันหยุด ปี 2570" })).toBeVisible();
  const row = page.getByTestId("holiday-row").filter({ hasText: "วันหยุดพิเศษ (ทดสอบ)" });
  await expect(row).toContainText("19 พ.ค. 2570");

  // The edit dialog, in Buddhist Era, passes axe.
  await row.getByRole("button", { name: /^แก้ไข/ }).click();
  const dialog = page.getByRole("dialog", { name: /แก้ไขวันหยุด/ });
  await expectDate(dialog, "วันที่", HOLIDAY);
  await expect(datePicker(dialog, "วันที่").year).toHaveValue("2570");
  await checkA11y(page);
  await dialog.getByRole("button", { name: "ยกเลิก" }).click();

  await switchTo(page, "พนักงาน");
  await expect(await previewDays(page)).toHaveText("4 วัน");
  // And the request goes through with that count (not just the preview).
  const form = page.getByRole("form", { name: "แบบฟอร์มใบลา" });
  await form.getByLabel("เหตุผลการลา").fill("ทดสอบวันหยุด");
  await form.getByRole("button", { name: "ยื่นใบลา" }).click();
  await expect(page.getByText("ยื่นใบลาแล้ว รอหัวหน้าอนุมัติ")).toBeVisible();
  const request = page.getByTestId("leave-row").filter({ hasText: "17 พ.ค. 2570" });
  await expect(request).toContainText("4 วัน");
  await expect(request).toContainText("รออนุมัติ");
});

test("a holiday over approved leave is refused, listing the request", async ({ page }) => {
  await demoLogin(page, "HR");
  await page.goto("/hr/settings?year=2027");
  const add = page.getByRole("form", { name: "เพิ่มวันหยุด" });
  await fillDate(add, "วันที่", BLOCKED);
  await add.getByLabel("ชื่อวันหยุด").fill("วันหยุดชน");
  await add.getByRole("button", { name: "เพิ่มวันหยุด" }).click();

  await expect(add.getByText(/มีใบลาที่รออนุมัติหรืออนุมัติแล้วทับวันนี้/).first()).toBeVisible();
  await expect(add.getByRole("listitem")).toHaveText([/\(EMP009\) · ลากิจ · 25 พ.ค. 2570 · อนุมัติแล้ว$/]);
  await expect(page.getByTestId("holiday-row").filter({ hasText: "วันหยุดชน" })).toHaveCount(0);
  await checkA11y(page);
});

test("the leave type form shows Thai field errors and keeps what was typed", async ({ page }) => {
  await demoLogin(page, "HR");
  await page.goto("/hr/settings");
  const row = page.getByTestId("leave-type-row").filter({ hasText: "ลาพักร้อน" });
  await row.getByRole("button", { name: /^แก้ไข/ }).click();
  const dialog = page.getByRole("dialog", { name: /แก้ไขประเภทการลา/ });
  await dialog.getByLabel("สิทธิ์ต่อปี (วัน)").fill("2.5");
  await dialog.getByRole("button", { name: "บันทึก" }).click();
  await expect(dialog.getByText("สิทธิ์ต่อปีต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป")).toBeVisible();
  await expect(dialog.getByLabel("สิทธิ์ต่อปี (วัน)")).toHaveValue("2.5");
  await expect(dialog.getByLabel("สิทธิ์ต่อปี (วัน)")).toBeFocused();
  await checkA11y(page);
  await dialog.getByRole("button", { name: "ยกเลิก" }).click();
  await expect(row).toContainText("6 วัน");
});

test("switching vacation off: the settings badge changes, the dashboard card says so instead of disappearing", async ({ page }) => {
  await demoLogin(page, "HR");
  await page.goto("/hr/settings");
  const row = page.getByTestId("leave-type-row").filter({ hasText: "ลาพักร้อน" });
  await expect(row.getByText("ใช้งาน", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: /^ปิดใช้งาน/ }).click();
  await expect(row.getByText("ปิดใช้งาน", { exact: true }).first()).toBeVisible();
  await checkA11y(page);

  // One row now reads "เปิดใช้งาน" and the others "ปิดใช้งาน"; the buttons still line up in every row.
  for (const name of [/^แก้ไข/, /^(เปิด|ปิด)ใช้งาน/]) {
    const boxes = await page.getByTestId("leave-type-row").getByRole("button", { name }).evaluateAll((buttons) =>
      buttons.map((button) => {
        const { x, width } = button.getBoundingClientRect();
        return { x: Math.round(x), width: Math.round(width) };
      }),
    );
    expect(boxes.length).toBeGreaterThan(1);
    expect(new Set(boxes.map((box) => box.x)).size, `${name} left edges`).toBe(1);
    expect(new Set(boxes.map((box) => box.width)).size, `${name} widths`).toBe(1);
  }

  await switchTo(page, "พนักงาน");
  const card = page.getByTestId("summary-vacation");
  await expect(card).toContainText("ลาพักร้อน");
  await expect(card).toContainText("ประเภทลานี้ถูกปิดใช้งาน");
  await checkA11y(page);

  await switchTo(page, "HR");
  await page.goto("/hr/settings");
  await row.getByRole("button", { name: /^เปิดใช้งาน/ }).click();
  await expect(row.getByText("ใช้งาน", { exact: true })).toBeVisible();
  await switchTo(page, "พนักงาน");
  await expect(page.getByTestId("summary-vacation")).not.toContainText("ประเภทลานี้ถูกปิดใช้งาน");
  await expect(page.getByTestId("summary-vacation")).toContainText("วัน");
});
