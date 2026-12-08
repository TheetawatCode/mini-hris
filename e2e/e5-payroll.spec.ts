/**
 * TEST_PLAN §5 E5: HR runs December 2569 — calculate → (a second HR user) approve → lock.
 * The table matches docs/payroll-golden.json, and no action is left once the run is locked.
 * December is then LOCKED for good, so the database is seeded again afterwards for the other specs.
 */
import { readFileSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";
import { formatBaht } from "../src/domain/money";
import { e2eSeedPassword } from "./database-url";
import { resetE2eDatabase } from "./global-setup";
import { checkA11y, demoLogin } from "./helpers";

type GoldenMonth = { month: number; grossAfterUnpaid: string; sso: string; wht: string; net: string };
const golden: { cases: Record<string, { months: GoldenMonth[] }> } = JSON.parse(
  readFileSync(new URL("../docs/payroll-golden.json", import.meta.url), "utf8"),
);
const baht = (text: string) => formatBaht(Number(text.replace(".", "")));

/** Seed employee → golden case (same as tests/integration/payroll-golden-seed.test.ts). */
const MATCHES: [string, string][] = [
  ["EMP008", "flat-15000"],
  ["EMP007", "flat-30000"],
  ["EMP010", "flat-50000"],
  ["EMP002", "flat-120000"],
  ["EMP006", "raise-30000-to-40000-july"],
  ["EMP009", "unpaid-2-days-march-30000"],
];

test.describe.configure({ mode: "serial" });
test.afterAll(() => resetE2eDatabase());

async function passwordLogin(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("อีเมล", { exact: true }).fill(email);
  await page.getByLabel("รหัสผ่าน", { exact: true }).fill(e2eSeedPassword());
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "หน้าแรก" })).toBeVisible();
}

test("E5: calculate, approve by a second HR user, lock", async ({ page, browser }) => {
  // HR 1 (the demo HR account) creates and calculates December.
  await demoLogin(page, "HR");
  await page.getByRole("link", { name: "รอบเงินเดือน" }).click();
  await expect(page.getByTestId("run-row")).toHaveCount(11);
  await checkA11y(page);
  await page.getByRole("button", { name: "สร้างรอบธันวาคม 2569" }).click();
  await expect(page.getByText(/สร้างรอบแล้ว/)).toBeVisible();
  await page.getByRole("button", { name: "คำนวณ", exact: true }).click();
  await expect(page.getByText(/^คำนวณแล้ว/)).toBeVisible();
  const runUrl = page.url();

  for (const [code, name] of MATCHES) {
    const december = golden.cases[name]!.months[11]!;
    const row = page.locator(`[data-testid="payslip-row"][data-code="${code}"]`);
    await expect(row.locator('[data-col="gross"]'), `${code} gross`).toHaveText(baht(december.grossAfterUnpaid));
    await expect(row.locator('[data-col="sso"]'), `${code} sso`).toHaveText(baht(december.sso));
    await expect(row.locator('[data-col="wht"]'), `${code} wht`).toHaveText(baht(december.wht));
    await expect(row.locator('[data-col="net"]'), `${code} net`).toHaveText(baht(december.net));
  }
  // Four-eyes: the calculator gets no approve button, and is told why.
  await expect(page.getByRole("button", { name: "อนุมัติ", exact: true })).toHaveCount(0);
  await expect(page.getByText(/ผู้อนุมัติต้องไม่ใช่ผู้คำนวณรอบนี้/)).toBeVisible();
  await checkA11y(page);

  // HR 2 approves, then locks.
  const context = await browser.newContext();
  const hr2 = await context.newPage();
  await passwordLogin(hr2, "arunee.k@example.com");
  await hr2.goto(runUrl);
  await hr2.getByRole("button", { name: "อนุมัติ", exact: true }).click();
  await expect(hr2.getByRole("dialog")).toBeVisible();
  await checkA11y(hr2);
  await hr2.getByRole("dialog").getByRole("button", { name: "ยืนยันอนุมัติ" }).click();
  await expect(hr2.getByText(/^อนุมัติแล้ว ปิดรอบ/)).toBeVisible();

  await hr2.getByRole("button", { name: "ปิดรอบ", exact: true }).click();
  await hr2.getByRole("dialog").getByRole("button", { name: "ยืนยันปิดรอบ" }).click();
  await expect(hr2.getByText(/^ปิดรอบแล้ว พนักงาน/)).toBeVisible();
  await expect(hr2.getByTestId("run-actions").getByRole("button")).toHaveCount(0);
  await expect(hr2.getByRole("heading", { name: /รอบธันวาคม 2569/ })).toContainText("ปิดรอบแล้ว");
  await checkA11y(hr2);
  await context.close();

  // The demo employee now has a December payslip.
  const employeeContext = await browser.newContext();
  const employee = await employeeContext.newPage();
  await demoLogin(employee, "พนักงาน");
  await employee.goto("/payslips");
  await expect(employee.getByTestId("my-payslip-row").first()).toContainText("ธันวาคม 2569");
  await employeeContext.close();
});
