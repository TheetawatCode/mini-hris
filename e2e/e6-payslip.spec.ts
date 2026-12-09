/**
 * TEST_PLAN §5 E6: an employee opens a payslip and previews it for printing (emulated `print` media).
 * The print button calls window.print(); in print the sidebar, top bar and buttons are hidden, the
 * payslip fits A4, the figures are those on screen and dates are in the Buddhist Era.
 */
import { expect, type Locator, test } from "@playwright/test";
import { checkA11y, demoLogin } from "./helpers";

// A4 at 96 dpi with the 12 mm page margins of app/globals.css.
const A4_CONTENT = { width: Math.floor(((210 - 24) / 25.4) * 96), height: Math.floor(((297 - 24) / 25.4) * 96) };

const lineCount = (locator: Locator) =>
  locator.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getClientRects().length;
  });

/** True when the element's text sits on a single line (one client rect for its text). */
const onOneLine = (locator: Locator) =>
  locator.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getClientRects().length === 1;
  });

test("E6: payslip on screen and in print preview", async ({ page }) => {
  await demoLogin(page, "พนักงาน");
  await page.getByRole("link", { name: "สลิปเงินเดือน" }).click();
  await expect(page.getByTestId("my-payslip-row")).toHaveCount(11);
  await checkA11y(page);
  await page.getByRole("link", { name: "ดูสลิป พฤศจิกายน 2569" }).click();

  const slip = page.getByTestId("payslip");
  await expect(slip.getByRole("heading", { name: "สลิปเงินเดือน" })).toBeVisible();
  // Golden flat-30000, November.
  await expect(page.getByTestId("payslip-gross")).toHaveText("฿ 30,000.00");
  await expect(page.getByTestId("payslip-sso")).toHaveText("฿ 875.00");
  await expect(page.getByTestId("payslip-wht")).toHaveText("฿ 164.59");
  await expect(page.getByTestId("payslip-net")).toHaveText("฿ 28,960.41");
  await expect(page.getByTestId("payslip-dates")).toHaveText("1 พ.ย. 2569 – 30 พ.ย. 2569");
  await expect(slip).toContainText("ระบบสาธิต ใช้ข้อมูลสมมติ ไม่ใช่คำแนะนำทางภาษีหรือกฎหมาย");
  await checkA11y(page);
  const onScreen = await slip.innerText();

  // The print note sits under the button on screen, and the YTD labels never break.
  const note = page.getByTestId("print-note");
  await expect(note).toContainText("ส่วนหัวและส่วนท้าย (Headers and footers)");
  await expect(note).toContainText("การตั้งค่าเพิ่มเติม");
  expect(await lineCount(note), "at most two lines at 1280px").toBeLessThanOrEqual(2);
  // One demo note on the page: the one inside the sheet, which is also what prints.
  await expect(page.getByText("ระบบสาธิต ใช้ข้อมูลสมมติ ไม่ใช่คำแนะนำทางภาษีหรือกฎหมาย")).toHaveCount(1);
  await expect(slip.getByTestId("payslip-ytd-sso")).toBeVisible();
  expect(await onOneLine(slip.getByText("ประกันสังคมสะสม", { exact: true }))).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await onOneLine(slip.getByText("ประกันสังคมสะสม", { exact: true })), "on a phone too").toBe(true);
  await checkA11y(page);
  await page.setViewportSize({ width: 1280, height: 800 });

  // The button calls window.print(); stub it so no system dialog opens.
  await page.evaluate(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed++;
    };
  });
  await page.getByRole("button", { name: "พิมพ์ / บันทึกเป็น PDF" }).click();
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);

  await page.setViewportSize(A4_CONTENT);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("aside")).toBeHidden();
  await expect(page.locator("header").filter({ hasText: "ระบบสาธิต · วันที่จำลอง" })).toBeHidden();
  await expect(page.getByRole("button", { name: "พิมพ์ / บันทึกเป็น PDF" })).toBeHidden();
  await expect(page.getByRole("link", { name: "สลิปของฉัน" })).toBeHidden();
  await expect(note).toBeHidden();
  await expect(slip).toBeVisible();
  expect(await onOneLine(slip.getByText("ประกันสังคมสะสม", { exact: true })), "in print").toBe(true);

  const box = (await slip.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(A4_CONTENT.width + 1);
  expect(box.y + box.height, "the payslip fits on one A4 page").toBeLessThanOrEqual(A4_CONTENT.height);
  expect(await slip.innerText()).toBe(onScreen);
});

test("E6: someone else's payslip is not found", async ({ page, browser }) => {
  await demoLogin(page, "หัวหน้า");
  await page.goto("/payslips");
  const href = await page.getByRole("link", { name: "ดูสลิป พฤศจิกายน 2569" }).getAttribute("href");

  const context = await browser.newContext();
  const employee = await context.newPage();
  await demoLogin(employee, "พนักงาน");
  await employee.goto(href!);
  await expect(employee.getByRole("heading", { name: "ไม่พบสลิปเงินเดือน" })).toBeVisible();
  await checkA11y(employee);
  await context.close();
});
