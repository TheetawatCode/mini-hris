/**
 * Startup check of the environment, run from next.config.ts so `pnpm dev`, `build` and `start`
 * stop at once instead of failing later inside a request. Relative imports only: the config
 * loader does not know the "@/" alias.
 */
import { z } from "zod";
import { parseIsoDay } from "./clock";

const EXAMPLE = 'DEMO_TODAY="2026-12-15"';

const envSchema = z
  .object({
    DEMO_MODE: z.string().optional(),
    DEMO_TODAY: z.string().optional(),
    // Direct connection for migrations only (prisma/migration-url.ts). Absent locally and in CI.
    DATABASE_URL_UNPOOLED: z.string().optional(),
  })
  .superRefine((env, ctx) => {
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

export function checkEnv(env: Record<string, string | undefined> = process.env): void {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`ตั้งค่า environment ไม่ถูกต้อง\n${result.error.issues.map((issue) => `- ${issue.message}`).join("\n")}`);
  }
}
