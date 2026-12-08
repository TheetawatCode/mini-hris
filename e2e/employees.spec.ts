/** HR manages employees: search, filter, field errors, edit, salary history, soft delete. */
import { expect, test } from "@playwright/test";
import { checkA11y, demoLogin } from "./helpers";

test.beforeEach(({ page }) => demoLogin(page, "HR"));

test("search, filter and empty state", async ({ page }) => {
  await page.goto("/hr/employees");
  await expect(page.getByRole("table")).toBeVisible();
  // Other specs add employees, so compare with what is there now. Nobody adds to ฝ่ายเทคโนโลยี.
  const total = await page.getByText(/^พบ \d+ คน$/).innerText();
  await checkA11y(page);

  const search = page.getByRole("search");
  await search.getByLabel("แผนก").selectOption({ label: "ฝ่ายเทคโนโลยี" });
  await search.getByRole("button", { name: "ค้นหา" }).click();
  await expect(page.getByText("พบ 5 คน")).toBeVisible();

  await search.getByLabel("สถานะ").selectOption("ENDED");
  await search.getByRole("button", { name: "ค้นหา" }).click();
  await expect(page.getByRole("heading", { name: "ไม่พบพนักงานตามเงื่อนไข" })).toBeVisible();
  await checkA11y(page);

  await page.getByRole("link", { name: "ล้างตัวกรอง" }).click();
  await expect(page.getByText(total, { exact: true })).toBeVisible();
  await expect(search.getByLabel("แผนก")).toHaveValue("");
});

test("field errors keep what was typed; edit, add salary, end employment", async ({ page }) => {
  await page.goto("/hr/employees/new");
  const form = page.getByRole("form", { name: "ข้อมูลพนักงาน" });
  await form.getByLabel("รหัสพนักงาน").fill("EMP001");
  await form.getByLabel("ชื่อ", { exact: true }).fill("ทดลอง");
  await form.getByLabel("แผนก").selectOption({ label: "ฝ่ายขาย" });
  await form.getByRole("button", { name: "บันทึก" }).click();

  await expect(form.getByLabel("นามสกุล")).toHaveAttribute("aria-invalid", "true");
  await expect(form.getByText("กรุณากรอกนามสกุล")).toBeVisible();
  await expect(form.getByLabel("ชื่อ", { exact: true })).toHaveValue("ทดลอง");
  await expect(form.getByLabel("แผนก")).not.toHaveValue("");
  await checkA11y(page);

  await form.getByLabel("นามสกุล").fill("สมมติ");
  await form.getByLabel("อีเมล").fill("thotlong.s@example.com");
  await form.getByLabel("ตำแหน่ง").fill("พนักงานขาย");
  await form.getByLabel("วันเริ่มงาน").fill("2026-12-01");
  await form.getByLabel(/เงินเดือนฐาน/).fill("20,000");
  await form.getByRole("button", { name: "บันทึก" }).click();
  await expect(form.getByText("รหัสพนักงานนี้ถูกใช้แล้ว")).toBeVisible();

  await form.getByLabel("รหัสพนักงาน").fill("EMP900");
  await form.getByRole("button", { name: "บันทึก" }).click();
  await expect(page.getByText("เพิ่มพนักงานแล้ว")).toBeVisible();
  await expect(page.getByText("ยังไม่เปิดใช้บัญชี")).toBeVisible();
  await expect(page.getByRole("cell", { name: "฿ 20,000.00" })).toBeVisible();
  await checkA11y(page);

  await form.getByLabel("ตำแหน่ง").fill("หัวหน้าทีมขาย");
  await form.getByRole("button", { name: "บันทึก" }).click();
  await expect(page.getByText("บันทึกข้อมูลแล้ว")).toBeVisible();
  await expect(form.getByLabel("ตำแหน่ง")).toHaveValue("หัวหน้าทีมขาย");

  const salary = page.getByRole("form", { name: "เพิ่มรายการเงินเดือน" });
  await salary.getByLabel("วันที่มีผล").fill("2026-12-08");
  await salary.getByLabel(/เงินเดือนใหม่/).fill("22500.50");
  await salary.getByRole("button", { name: "เพิ่มรายการ" }).click();
  await expect(page.getByRole("cell", { name: "฿ 22,500.50" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "฿ 20,000.00" })).toBeVisible();
  await expect(salary.getByLabel(/เงินเดือนใหม่/)).toHaveValue("");

  await page.getByRole("button", { name: "บันทึกการพ้นสภาพ" }).click();
  const dialog = page.getByRole("dialog");
  await checkA11y(page);
  await dialog.getByLabel("วันสุดท้ายของการทำงาน").fill("2026-12-14");
  await dialog.getByRole("button", { name: "ยืนยัน" }).click();
  await expect(page.getByText("พ้นสภาพแล้ว", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "บันทึกการพ้นสภาพ" })).toHaveCount(0);
});

test("demo accounts show why email, role and employment are locked", async ({ page }) => {
  await page.goto("/hr/employees?q=pimchanok");
  await page.getByRole("link", { name: /พิมพ์ชนก/ }).click();
  const form = page.getByRole("form", { name: "ข้อมูลพนักงาน" });
  await expect(page.getByText(/^บัญชีสาธิต: ขณะเปิดโหมดสาธิต/)).toBeVisible();
  await expect(form.getByLabel("อีเมล")).not.toBeEditable();
  await expect(form.getByLabel("บทบาทในระบบ")).toBeDisabled();
  await expect(page.getByRole("button", { name: "บันทึกการพ้นสภาพ" })).toHaveCount(0);
  await checkA11y(page);

  // Other fields still save, with the locked values sent unchanged.
  await form.getByRole("button", { name: "บันทึก" }).click();
  await expect(page.getByText("บันทึกข้อมูลแล้ว")).toBeVisible();
});

test("error state offers a retry", async ({ page }) => {
  await page.goto("/hr/employees/new");
  const form = page.getByRole("form", { name: "ข้อมูลพนักงาน" });
  await expect(form).toBeVisible();
  // Break the Server Action request.
  await page.route("**/hr/employees/new", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await form.getByRole("button", { name: "บันทึก" }).click();
  await expect(page.getByRole("button", { name: "ลองใหม่" })).toBeVisible();
  await checkA11y(page);
});
