// Temporary, together with the route (docs/BACKLOG.md M5).
import { expect, test } from "@playwright/test";
import { demoLogin } from "./helpers";

test("the PDF spike renders for HR with the embedded font", async ({ page }) => {
  await demoLogin(page, "HR");
  const response = await page.request.get("/api/dev/pdf-spike");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  const body = await response.body();
  expect(body.subarray(0, 5).toString()).toBe("%PDF-");
  expect(body.toString("latin1")).toContain("IBMPlexSansThai");
});

test("the PDF spike is HR only", async ({ page }) => {
  await demoLogin(page, "พนักงาน");
  expect((await page.request.get("/api/dev/pdf-spike")).status()).toBe(403);
});
