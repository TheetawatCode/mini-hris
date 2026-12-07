/**
 * TEST_PLAN §5 E8, M2 version: keyboard only, with a visible focus ring at every stop.
 * Uses the employee form; the leave request version arrives with the leave pages (M3, docs/BACKLOG.md).
 */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { checkA11y } from "./helpers";

/** The focused element draws the 2px ring from globals.css. */
async function expectFocusRing(page: Page) {
  const ring = await page.evaluate(() => {
    const element = document.activeElement as HTMLElement;
    const style = getComputedStyle(element);
    return { element: element.outerHTML.slice(0, 120), style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
  });
  expect(ring.style, ring.element).not.toBe("none");
  expect(ring.width, ring.element).toBeGreaterThanOrEqual(2);
}

/** Presses Tab until `target` has focus, checking the ring at every stop on the way. */
async function tabTo(page: Page, target: Locator) {
  for (let presses = 0; presses < 60; presses++) {
    await page.keyboard.press("Tab");
    // A date input is several Tab stops (day, month, year) inside one element.
    if (await page.evaluate(() => document.activeElement !== document.body)) await expectFocusRing(page);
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

test("E8 HR signs in and adds an employee without a mouse", async ({ page }) => {
  await page.goto("/login");
  await tabTo(page, page.getByRole("button", { name: "เข้าใช้เป็น HR" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "หน้าแรก" })).toBeVisible();

  await tabTo(page, page.getByRole("link", { name: "พนักงาน", exact: true }));
  await page.keyboard.press("Enter");
  await tabTo(page, page.getByRole("link", { name: "เพิ่มพนักงาน" }));
  await page.keyboard.press("Enter");

  const form = page.getByRole("form", { name: "ข้อมูลพนักงาน" });
  const type = async (label: string | RegExp, value: string) => {
    await tabTo(page, form.getByLabel(label, { exact: true }));
    await page.keyboard.type(value);
  };
  await type("รหัสพนักงาน", "EMP800");
  await type("อีเมล", "keyboard.s@example.com");
  await type("ชื่อ", "แป้นพิมพ์");
  await type("นามสกุล", "สมมติ");

  await tabTo(page, form.getByLabel("แผนก"));
  await typeAhead(page, "ฝ"); // the first department starting with ฝ
  await expect(form.getByLabel("แผนก")).not.toHaveValue("");
  await type("ตำแหน่ง", "พนักงานขาย");

  await tabTo(page, form.getByLabel("วันเริ่มงาน"));
  // Day/month order differs between operating systems, so use a date that reads the same both ways.
  await page.keyboard.type("05052026");
  await expect(form.getByLabel("วันเริ่มงาน")).toHaveValue("2026-05-05");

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
