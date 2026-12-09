/**
 * TEST_PLAN §5 E2–E4 and the leave attachment rules. Business today is DEMO_TODAY = 2026-12-15.
 * E3 approves the request E2 submits, so this file runs in order.
 */
import { expect, type Page, test } from "@playwright/test";
import { DEMO_ACCOUNTS } from "../src/server/auth/demo";
import { deleteLeaveOf } from "./db";
import { checkA11y, datePicker, demoLogin, expectDate, fillDate } from "./helpers";

test.describe.configure({ mode: "serial" });

async function switchTo(page: Page, role: "พนักงาน" | "หัวหน้า" | "HR") {
  await page.context().clearCookies();
  await demoLogin(page, role);
}

test.beforeAll(async () => {
  await deleteLeaveOf(DEMO_ACCOUNTS.EMPLOYEE);
});

test("the TopBar shows the simulated date in Buddhist Era", async ({ page }) => {
  await demoLogin(page, "พนักงาน");
  await expect(page.getByTestId("demo-date")).toHaveText("ระบบสาธิต · วันที่จำลอง 15 ธ.ค. 2569");
});

test("E2 employee requests 2 days of vacation: live day count, pending, balance goes down", async ({ page }) => {
  await demoLogin(page, "พนักงาน");
  await page.getByRole("link", { name: "ใบลาของฉัน" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "ใบลาของฉัน" })).toBeVisible();
  await expect(page.getByTestId("balance-VACATION")).toContainText("คงเหลือ 6 วัน");
  await expect(page.getByRole("heading", { name: "ยังไม่มีใบลา" })).toBeVisible(); // empty state
  await checkA11y(page);

  await page.getByRole("link", { name: "ยื่นใบลา", exact: true }).click();
  const form = page.getByRole("form", { name: "แบบฟอร์มใบลา" });
  await form.getByLabel("ประเภทการลา").selectOption({ label: "ลาพักร้อน (คงเหลือ 6 วัน)" });
  await fillDate(form, "วันเริ่มลา", "2026-12-28");
  await fillDate(form, "วันสิ้นสุด", "2026-12-29");
  // The picker shows the Buddhist Era and submits ISO.
  await expect(datePicker(form, "วันเริ่มลา").year).toHaveValue("2569");
  await expectDate(form, "วันเริ่มลา", "2026-12-28");

  await expect(page.getByTestId("preview-days")).toHaveText("2 วัน");
  await expect(page.getByTestId("preview-balance")).toContainText("6 วัน → 4 วัน");
  // Change the end date: the count follows without saving.
  await fillDate(form, "วันสิ้นสุด", "2026-12-30");
  await expect(page.getByTestId("preview-days")).toHaveText("3 วัน");
  await fillDate(form, "วันสิ้นสุด", "2026-12-29");
  await expect(page.getByTestId("preview-days")).toHaveText("2 วัน");

  await form.getByLabel("เหตุผลการลา").fill("พักผ่อนช่วงปีใหม่");
  await checkA11y(page);
  await form.getByRole("button", { name: "ยื่นใบลา" }).click();

  await expect(page.getByText("ยื่นใบลาแล้ว รอหัวหน้าอนุมัติ")).toBeVisible();
  const row = page.getByTestId("leave-row").filter({ hasText: "28 ธ.ค. 2569 – 29 ธ.ค. 2569" });
  await expect(row.getByText("รออนุมัติ")).toBeVisible();
  await expect(page.getByTestId("balance-VACATION")).toContainText("คงเหลือ 4 วัน");
  await checkA11y(page);
});

test("E3 manager approves; the employee sees อนุมัติแล้ว", async ({ page }) => {
  await demoLogin(page, "หัวหน้า");
  await page.getByRole("link", { name: "อนุมัติใบลา" }).click();
  const item = page.getByTestId("approval-item").filter({ hasText: "พิมพ์ชนก" }).filter({ hasText: "28 ธ.ค. 2569" });
  await expect(item).toBeVisible();
  await checkA11y(page);
  await item.getByRole("button", { name: /^อนุมัติ:/ }).click();
  await expect(page.getByText("อนุมัติใบลาแล้ว")).toBeVisible();
  await expect(item).toHaveCount(0);

  await switchTo(page, "พนักงาน");
  await page.goto("/leave");
  const row = page.getByTestId("leave-row").filter({ hasText: "28 ธ.ค. 2569 – 29 ธ.ค. 2569" });
  await expect(row.getByText("อนุมัติแล้ว")).toBeVisible();
  await expect(row.getByText("โดย ธนพล รุ่งเรืองกิจ")).toBeVisible();

  // The team calendar shows the approved days.
  await page.getByRole("link", { name: "ปฏิทินทีม" }).click();
  await expect(page.getByRole("heading", { name: "ธันวาคม 2569" })).toBeVisible();
  for (const date of ["2026-12-28", "2026-12-29"]) {
    const entry = page.locator(`td[data-date="${date}"]`).getByTestId("calendar-entry").filter({ hasText: "พิมพ์ชนก" });
    await expect(entry).toContainText("อนุมัติแล้ว");
  }
  await checkA11y(page);
});

test("E4 manager rejects without a reason: error at the field, nothing saved", async ({ page }) => {
  await demoLogin(page, "หัวหน้า");
  await page.goto("/leave/approvals");
  const item = page.getByTestId("approval-item").filter({ hasText: "กิตติศักดิ์" });
  await item.getByRole("button", { name: "ไม่อนุมัติ" }).click();
  const dialog = page.getByRole("dialog", { name: "ไม่อนุมัติใบลา" });
  await expect(dialog).toBeVisible();
  await checkA11y(page);

  await dialog.getByRole("button", { name: "ยืนยันไม่อนุมัติ" }).click();
  const note = dialog.getByLabel("เหตุผลที่ไม่อนุมัติ");
  await expect(dialog.getByText("กรุณากรอกเหตุผลที่ไม่อนุมัติ")).toBeVisible();
  await expect(note).toHaveAttribute("aria-invalid", "true");
  await expect(note).toBeFocused();
  await checkA11y(page);

  await page.reload();
  await expect(page.getByTestId("approval-item").filter({ hasText: "กิตติศักดิ์" })).toBeVisible();
});

test("attachments: type from the bytes, downloaded as a file with nosniff", async ({ page }) => {
  await deleteLeaveOf(DEMO_ACCOUNTS.EMPLOYEE, "SICK");
  await demoLogin(page, "พนักงาน");
  await page.goto("/leave/new");
  const form = page.getByRole("form", { name: "แบบฟอร์มใบลา" });
  await form.getByLabel("ประเภทการลา").selectOption({ label: "ลาป่วย (คงเหลือ 30 วัน)" });
  await fillDate(form, "วันเริ่มลา", "2027-01-05");
  await fillDate(form, "วันสิ้นสุด", "2027-01-07");
  await form.getByLabel("เหตุผลการลา").fill("ไข้หวัดใหญ่");
  await expect(page.getByText("ต้องแนบไฟล์ประกอบ")).toBeVisible();

  const file = form.getByLabel(/^ไฟล์แนบ/);
  // Thai file field: our button and text, not the browser's "Choose File / No file chosen".
  await expect(form.getByText("ยังไม่ได้เลือกไฟล์")).toBeVisible();
  await expect(form.getByText("เลือกไฟล์", { exact: true })).toBeVisible();
  const native = (await file.boundingBox())!;
  expect(native.width * native.height, "the native input is visually hidden").toBeLessThanOrEqual(1);
  await checkA11y(page);
  // Keyboard: the hidden input takes focus and the button look-alike draws the 2px ring.
  await file.focus();
  const ring = await form.getByText("เลือกไฟล์", { exact: true }).evaluate((element) => {
    const style = getComputedStyle(element);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(ring.style).not.toBe("none");
  expect(ring.width).toBeGreaterThanOrEqual(2);
  // A Windows executable renamed to .pdf, sent with a PDF MIME type.
  await file.setInputFiles({ name: "medical.pdf", mimeType: "application/pdf", buffer: Buffer.from([0x4d, 0x5a, 0x90, 0, 3, 0]) });
  await form.getByRole("button", { name: "ยื่นใบลา" }).click();
  await expect(form.getByText("medical.pdf")).toBeVisible(); // the chosen name is shown
  await expect(form.getByText("รองรับเฉพาะไฟล์ PDF, JPG หรือ PNG")).toBeVisible();

  await file.setInputFiles({ name: "ใบรับรองแพทย์.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n%%EOF\n") });
  await form.getByRole("button", { name: "ยื่นใบลา" }).click();
  await expect(page.getByText("ยื่นใบลาแล้ว รอหัวหน้าอนุมัติ")).toBeVisible();

  const link = page.getByTestId("leave-row").filter({ hasText: "ลาป่วย" }).getByRole("link", { name: "ไฟล์แนบ" });
  const response = await page.request.get((await link.getAttribute("href"))!);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-disposition"]).toMatch(/^attachment;/);
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["content-type"]).toBe("application/pdf");

  // HR may download it; a signed-out request may not.
  const href = (await link.getAttribute("href"))!;
  await switchTo(page, "HR");
  expect((await page.request.get(href)).status()).toBe(200);
  await page.context().clearCookies();
  expect([401, 307, 302]).toContain((await page.request.get(href, { maxRedirects: 0 })).status());
});

test("an empty sick-leave form (3+ days) shows the reason and the file errors at the same time", async ({ page }) => {
  await deleteLeaveOf(DEMO_ACCOUNTS.EMPLOYEE, "SICK");
  await demoLogin(page, "พนักงาน");
  await page.goto("/leave/new");
  const form = page.getByRole("form", { name: "แบบฟอร์มใบลา" });
  await form.getByLabel("ประเภทการลา").selectOption({ label: "ลาป่วย (คงเหลือ 30 วัน)" });
  await fillDate(form, "วันเริ่มลา", "2027-03-02");
  await fillDate(form, "วันสิ้นสุด", "2027-03-04");
  await expect(page.getByText("ต้องแนบไฟล์ประกอบ")).toBeVisible();
  await form.getByRole("button", { name: "ยื่นใบลา" }).click();

  // Both at once, not the reason first and the file only after a second submit.
  await expect(form.getByText("กรุณากรอกเหตุผลการลา")).toBeVisible();
  const message = form.getByText("กรุณาแนบไฟล์ประกอบ", { exact: true });
  await expect(message).toBeVisible();

  const file = form.getByLabel(/^ไฟล์แนบ/);
  await expect(file).toHaveAttribute("aria-invalid", "true");
  const messageId = await message.getAttribute("id");
  expect(await file.getAttribute("aria-describedby")).toContain(messageId!);
  // The button look-alike has the red border (a valid field, the leave type, does not).
  const border = await form.getByText("เลือกไฟล์", { exact: true }).evaluate((element) => getComputedStyle(element).borderTopColor);
  const hairline = await form.getByLabel("ประเภทการลา").evaluate((element) => getComputedStyle(element).borderTopColor);
  expect(border).not.toBe(hairline);
  expect(await form.getByLabel("เหตุผลการลา").getAttribute("aria-invalid")).toBe("true");
  await checkA11y(page);

  // Nothing was saved.
  await page.goto("/leave");
  await expect(page.getByTestId("leave-row").filter({ hasText: "ลาป่วย" })).toHaveCount(0);
});
