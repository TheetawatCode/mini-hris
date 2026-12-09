/**
 * TEST_PLAN §5 E8: keyboard only, with a visible focus ring at every stop.
 * A leave request from start to finish (M3), and the employee form (M2).
 */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { DEMO_ACCOUNTS } from "../src/server/auth/demo";
import { deleteLeaveOf } from "./db";
import { checkA11y, datePicker, expectDate } from "./helpers";

/**
 * Presses Tab until `target` has focus, checking at every stop that the focused element draws the
 * 2px ring from globals.css.
 */
async function tabTo(page: Page, target: Locator) {
  for (let presses = 0; presses < 60; presses++) {
    await page.keyboard.press("Tab");
    // Read in one step, so focus cannot move between finding the element and measuring it.
    const ring = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      const style = getComputedStyle(element);
      return { element: element.outerHTML.slice(0, 120), style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
    });
    if (ring) {
      expect(ring.style, ring.element).not.toBe("none");
      expect(ring.width, ring.element).toBeGreaterThanOrEqual(2);
    }
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Tab never reached ${target}`);
}

/**
 * One real key press of a Thai character, which a closed <select> uses for type-ahead.
 * keyboard.type() only inserts text for such characters, and arrow keys open an OS popup on macOS.
 */
async function typeAhead(page: Page, key: string) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key, text: key, unmodifiedText: key });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key });
  await cdp.detach();
}

test("E8 HR signs in and adds an employee without a mouse", async ({ page }, testInfo) => {
  // Unique per repeat and retry: they share one database.
  const run = `${testInfo.repeatEachIndex}${testInfo.retry}`;
  await page.goto("/login");
  await tabTo(page, page.getByRole("button", { name: "เข้าใช้เป็น HR" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "หน้าแรก" })).toBeVisible();

  await tabTo(page, page.getByRole("link", { name: "พนักงาน", exact: true }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("table")).toBeVisible();
  await tabTo(page, page.getByRole("link", { name: "เพิ่มพนักงาน" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "เพิ่มพนักงาน" })).toBeVisible();

  const form = page.getByRole("form", { name: "ข้อมูลพนักงาน" });
  await expect(form).toBeVisible();
  const type = async (label: string | RegExp, value: string) => {
    await tabTo(page, form.getByLabel(label, { exact: true }));
    await page.keyboard.type(value);
  };
  await type("รหัสพนักงาน", `EMP8${run}`);
  await type("อีเมล", `keyboard${run}.s@example.com`);
  await type("ชื่อ", "แป้นพิมพ์");
  await type("นามสกุล", "สมมติ");

  await tabTo(page, form.getByLabel("แผนก"));
  await typeAhead(page, "ฝ"); // the first department starting with ฝ
  await expect(form.getByLabel("แผนก")).not.toHaveValue("");
  await type("ตำแหน่ง", "พนักงานขาย");

  // The date picker: day and month are selects (type-ahead), the year is typed in พ.ศ.
  const start = datePicker(form, "วันเริ่มงาน");
  await tabTo(page, start.day);
  await page.keyboard.type("12");
  await tabTo(page, start.month);
  await typeAhead(page, "ธ"); // ธันวาคม, the only month starting with ธ
  await tabTo(page, start.year);
  await page.keyboard.type("2569");
  await expectDate(form, "วันเริ่มงาน", "2026-12-12");

  await type(/^เงินเดือนฐาน/, "25000");
  await tabTo(page, form.getByRole("checkbox"));
  await page.keyboard.press("Space");
  await page.keyboard.press("Space");
  await tabTo(page, form.getByRole("button", { name: "บันทึก" }));
  await page.keyboard.press("Enter");

  await expect(page.getByText("เพิ่มพนักงานแล้ว")).toBeVisible();
  await checkA11y(page);

  // The dialog opens and closes from the keyboard, and gives focus back.
  const end = page.getByRole("button", { name: "บันทึกการพ้นสภาพ" });
  await tabTo(page, end);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await checkA11y(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(end).toBeFocused();
});

test("E8 a manager requests leave without a mouse", async ({ page }) => {
  await deleteLeaveOf(DEMO_ACCOUNTS.MANAGER);
  await page.goto("/login");
  await tabTo(page, page.getByRole("button", { name: "เข้าใช้เป็นหัวหน้า" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "หน้าแรก" })).toBeVisible();

  await tabTo(page, page.getByRole("link", { name: "ใบลาของฉัน" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "ใบลาของฉัน" })).toBeVisible();
  await tabTo(page, page.getByRole("link", { name: "ยื่นใบลา", exact: true }));
  await page.keyboard.press("Enter");
  const form = page.getByRole("form", { name: "แบบฟอร์มใบลา" });
  await expect(form).toBeVisible();

  await tabTo(page, form.getByLabel("ประเภทการลา"));
  await typeAhead(page, "ล"); // ลาพักร้อน, the first type starting with ล
  await expect(form.getByLabel("ประเภทการลา")).not.toHaveValue("");

  // Tue 2 Feb 2570. Once the start is complete the end follows it.
  const leaveStart = datePicker(form, "วันเริ่มลา");
  await tabTo(page, leaveStart.day);
  await page.keyboard.type("2");
  await tabTo(page, leaveStart.month);
  await typeAhead(page, "ก"); // กุมภาพันธ์ is the first month starting with ก
  await expect(leaveStart.month).toHaveValue("2");
  await tabTo(page, leaveStart.year);
  await page.keyboard.type("2570");
  await expectDate(form, "วันเริ่มลา", "2027-02-02");
  await expectDate(form, "วันสิ้นสุด", "2027-02-02");

  await tabTo(page, form.getByLabel("ช่วงเวลา"));
  await typeAhead(page, "ค"); // ครึ่งเช้า
  await expect(page.getByTestId("preview-days")).toHaveText("0.5 วัน");

  await tabTo(page, form.getByLabel("เหตุผลการลา"));
  await page.keyboard.type("ธุระส่วนตัว");
  await tabTo(page, form.getByRole("button", { name: "ยื่นใบลา" }));
  await page.keyboard.press("Enter");
  await expect(page.getByText("ยื่นใบลาแล้ว รอหัวหน้าอนุมัติ")).toBeVisible();
  await checkA11y(page);

  // The cancel dialog opens and closes from the keyboard, and gives focus back.
  const cancel = page.getByTestId("leave-row").filter({ hasText: "2 ก.พ. 2570" }).getByRole("button", { name: "ยกเลิก" });
  await tabTo(page, cancel);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "ยกเลิกใบลา" })).toBeVisible();
  await checkA11y(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(cancel).toBeFocused();
});
