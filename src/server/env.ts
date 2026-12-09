/**
 * Startup check of the environment, run from next.config.ts so `pnpm dev`, `build` and `start`
 * stop at once instead of failing later inside a request. Relative imports only: the config
 * loader does not know the "@/" alias.
 */
import { z } from "zod";
import { parseIsoDay } from "./clock";

const EXAMPLE = 'DEMO_TODAY="2026-12-15"';

type Env = Record<string, string | undefined>;

/**
 * E2E_FAULTS=true lets a cookie break pages on purpose (src/server/fault.ts). Never on a deployed
 * server: NODE_ENV=production or any VERCEL_ENV. Returns the reason, or null when the setting is fine.
 * (e2e runs `next start` with NODE_ENV=test, see playwright.config.ts.)
 */
export function e2eFaultsRefusal(env: Env): string | null {
  if (env.E2E_FAULTS !== "true") return null;
  const where = env.NODE_ENV === "production" ? "NODE_ENV=production" : env.VERCEL_ENV?.trim() ? `VERCEL_ENV=${env.VERCEL_ENV.trim()}` : null;
  return where
    ? `E2E_FAULTS=true ใช้ร่วมกับ ${where} ไม่ได้ เพราะเปิดให้ cookie ทำให้หน้าเว็บพังได้ ให้ลบ E2E_FAULTS ออกจาก environment (ใช้เฉพาะตอนรัน e2e)`
    : null;
}

const envSchema = z
  .object({
    DEMO_MODE: z.string().optional(),
    DEMO_TODAY: z.string().optional(),
    // Direct connection for migrations only (prisma/migration-url.ts). Absent locally and in CI.
    DATABASE_URL_UNPOOLED: z.string().optional(),
    E2E_FAULTS: z.string().optional(),
    NODE_ENV: z.string().optional(),
    VERCEL_ENV: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    const refusal = e2eFaultsRefusal(env);
    if (refusal) ctx.addIssue({ code: "custom", path: ["E2E_FAULTS"], message: refusal });
    if (env.DEMO_MODE !== "true") return;
    const today = env.DEMO_TODAY?.trim() ?? "";
    if (parseIsoDay(today)) return;
    const problem = today ? `DEMO_TODAY="${today}" ไม่ใช่วันที่รูปแบบ YYYY-MM-DD (ค.ศ.)` : "ไม่มี DEMO_TODAY";
    ctx.addIssue({
      code: "custom",
      path: ["DEMO_TODAY"],
      message: `DEMO_MODE=true แต่${problem} ให้เพิ่มหรือแก้บรรทัดนี้ใน .env: ${EXAMPLE} (หรือปิดโหมดสาธิตด้วย DEMO_MODE="false")`,
    });
  });

export function checkEnv(env: Env = process.env): void {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`ตั้งค่า environment ไม่ถูกต้อง\n${result.error.issues.map((issue) => `- ${issue.message}`).join("\n")}`);
  }
}
