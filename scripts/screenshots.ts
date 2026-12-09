/**
 * pnpm screenshots   (needs `pnpm build` first)
 *
 * Captures docs/screenshots/*.png from the seed data: 1280 px wide, and 390 px for some pages. Runs the
 * production build (no Next dev button) with the demo clock on 15 Dec 2569, as the live demo does.
 */
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";
import { startApp } from "./lib/app-server";
import { DESKTOP, MOBILE, SHOTS, fileName, type Role, type Size } from "./lib/screenshot-pages";

const OUT = "docs/screenshots";
const APP_PORT = 3201;

async function signIn(page: Page, baseUrl: string, role: Role) {
  await page.goto(`${baseUrl}/login`);
  await page.getByRole("button", { name: `เข้าใช้เป็น${role === "HR" ? " " : ""}${role}` }).click();
  await page.getByRole("heading", { level: 1, name: "หน้าแรก" }).waitFor();
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const app = await startApp(APP_PORT);
  const browser = await chromium.launch();
  try {
    for (const size of ["desktop", "mobile"] as Size[]) {
      const viewport = size === "desktop" ? DESKTOP : MOBILE;
      for (const shot of SHOTS.filter((s) => size === "desktop" || s.mobile)) {
        // A fresh context per shot: the signed-in role differs and login has to be seen signed out.
        const context = await browser.newContext({
          viewport,
          locale: "th-TH",
          timezoneId: "Asia/Bangkok",
          deviceScaleFactor: size === "mobile" ? 2 : 1,
          isMobile: size === "mobile",
        });
        const page = await context.newPage();
        if (shot.role) await signIn(page, app.baseUrl, shot.role);
        let path = shot.path;
        if (path === "payslip") {
          await page.goto(`${app.baseUrl}/payslips`);
          const href = await page.getByRole("link", { name: /ดูสลิป/ }).first().getAttribute("href");
          if (!href) throw new Error("No payslip to capture");
          path = href;
        }
        await page.goto(`${app.baseUrl}${path}`);
        await page.getByRole("heading", { level: 1, name: shot.ready }).first().waitFor();
        // The heading renders before streamed content: wait for the loading state to go.
        await page.getByText("กำลังโหลดข้อมูล").first().waitFor({ state: "hidden" });
        await page.waitForLoadState("networkidle");
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${OUT}/${fileName(shot, size)}`, fullPage: false });
        console.log(fileName(shot, size));
        await context.close();
      }
    }
  } finally {
    await browser.close();
    await app.stop();
  }
}

await main();
