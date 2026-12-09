/**
 * pnpm lighthouse [--label before|after]   (needs `pnpm build` first)
 *
 * Measures the production build: /login, dashboard, /leave/new, a payslip and /hr/payroll, mobile and
 * desktop, with Lighthouse's own default settings for each (mobile: simulated slow 4G + 4x CPU slowdown;
 * desktop: the desktop preset). Nothing is tuned to lift a score. Writes docs/lighthouse/<label>.json and
 * regenerates docs/LIGHTHOUSE.md (before → after when both exist). Exit code 1 if any score is under 90.
 */
import { mkdirSync, mkdtempSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type BrowserContext } from "@playwright/test";
import lighthouse from "lighthouse";
import desktopConfig from "lighthouse/core/config/desktop-config.js";
import { startApp } from "./lib/app-server";
import {
  DEVICES,
  PAGES,
  failures,
  renderComparison,
  renderTable,
  scoresFrom,
  type Device,
  type Measurement,
} from "./lib/lighthouse-report";

const APP_PORT = 3200;
const CHROME_PORT = 9223;
const RUNS = 1;

const label = process.argv.includes("--label") ? process.argv[process.argv.indexOf("--label") + 1] : "after";
if (label !== "before" && label !== "after") throw new Error('--label must be "before" or "after"');

async function demoLogin(context: BrowserContext, baseUrl: string, role: "HR") {
  const page = await context.newPage();
  await page.goto(`${baseUrl}/login`);
  await page.getByRole("button", { name: `เข้าใช้เป็น ${role}` }).click();
  await page.getByRole("heading", { level: 1, name: "หน้าแรก" }).waitFor();
  return page;
}

async function main() {
  const app = await startApp(APP_PORT);
  const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "lh-chrome-")), {
    headless: true,
    args: [`--remote-debugging-port=${CHROME_PORT}`],
  });
  const measurements: Measurement[] = [];
  try {
    const measure = async (name: string, url: string, device: Device) => {
      let result;
      for (let run = 0; run < RUNS; run++) {
        result = await lighthouse(
          url,
          {
            port: CHROME_PORT,
            output: "json",
            logLevel: "error",
            onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
            // Keep the sign-in cookie; the default would clear storage before each run.
            disableStorageReset: true,
          },
          device === "desktop" ? desktopConfig : undefined,
        );
      }
      if (!result) throw new Error("Lighthouse returned nothing");
      // A signed-out redirect would measure /login instead of the page: refuse to record that.
      const landed = new URL(result.lhr.finalDisplayedUrl);
      if (landed.pathname !== new URL(url).pathname) throw new Error(`${url} ended on ${landed.pathname}`);
      for (const [id, audit] of Object.entries(result.lhr.audits)) {
        if (audit.score !== null && audit.score < 1 && result.lhr.categories.seo?.auditRefs.some((ref) => ref.id === id && ref.weight > 0)) {
          console.log(`  seo audit not passed: ${id}`);
        }
      }
      const scores = scoresFrom(result.lhr.categories);
      console.log(`${name} (${device}):`, scores);
      measurements.push({ page: name, device, scores });
    };

    // Signed out first, so /login is not redirected to the dashboard.
    for (const spec of PAGES.filter((p) => !p.auth)) {
      for (const device of DEVICES) await measure(spec.name, `${app.baseUrl}${spec.path}`, device);
    }

    const page = await demoLogin(context, app.baseUrl, "HR");
    await page.goto(`${app.baseUrl}/payslips`);
    const slipHref = await page.getByRole("link", { name: /ดูสลิป/ }).first().getAttribute("href");
    if (!slipHref) throw new Error("No payslip link on /payslips");
    await page.close();

    for (const spec of PAGES.filter((p) => p.auth)) {
      const path = spec.path === "payslip" ? slipHref : spec.path;
      for (const device of DEVICES) await measure(spec.name, `${app.baseUrl}${path}`, device);
    }
  } finally {
    await context.close();
    await app.stop();
  }

  mkdirSync("docs/lighthouse", { recursive: true });
  writeFileSync(`docs/lighthouse/${label}.json`, `${JSON.stringify(measurements, null, 2)}\n`);
  const read = (name: string): Measurement[] | null =>
    existsSync(`docs/lighthouse/${name}.json`) ? (JSON.parse(readFileSync(`docs/lighthouse/${name}.json`, "utf8")) as Measurement[]) : null;
  const before = read("before");
  const after = read("after");
  const parts = ["# Lighthouse", "", "สร้างโดย `pnpm lighthouse` (ห้ามแก้มือ) วัดบน production build ด้วยค่าเริ่มต้นของ Lighthouse; เป้า ≥ 90 ทุกหมวด ตัวหนา = ต่ำกว่าเป้า", ""];
  if (before && after) parts.push("## ก่อน → หลัง", "", renderComparison(before, after), "");
  else parts.push("## ผลล่าสุด", "", renderTable(measurements), "");
  parts.push(
    "## ข้อจำกัดของการวัด",
    "",
    "- วัดบน `localhost` กับ Postgres ในเครื่อง ไม่มี latency ของเครือข่ายหรือ Neon/Vercel จริง คะแนน Performance บนเว็บจริงอาจต่ำกว่านี้",
    "- วัดรอบเดียวต่อหน้า/อุปกรณ์ ด้วยค่าเริ่มต้นของ Lighthouse (mobile = จำลอง 4G ช้า + CPU ช้าลง 4 เท่า) ไม่ได้ปรับค่าใด ๆ",
    "- หน้าหลังเข้าสู่ระบบวัดในฐานะ HR ของโหมดสาธิต (`DEMO_TODAY=2026-12-15`) และสคริปต์จะล้มถ้าหน้าถูกเปลี่ยนเส้นทางไปที่อื่น",
    "",
  );
  writeFileSync("docs/LIGHTHOUSE.md", parts.join("\n"));

  const bad = failures(measurements);
  console.log(bad.length ? `${bad.length} measurement(s) under 90` : "All scores ≥ 90");
  process.exitCode = bad.length ? 1 : 0;
}

await main();
