import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { requireUser, UnauthenticatedError } from "@/server/auth";
import { isDemoMode } from "@/server/auth/demo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "เข้าสู่ระบบ · Mini HRIS" };

export default async function LoginPage() {
  // DEMO_MODE is read per request, so turning it off takes effect without a rebuild.
  await connection();
  const demo = isDemoMode();

  const signedIn = await requireUser().then(
    () => true,
    (error: unknown) => {
      if (error instanceof UnauthenticatedError) return false;
      throw error;
    },
  );
  if (signedIn) redirect("/");

  return (
    <main className="grid min-h-dvh place-items-center bg-navy p-(--space-4)">
      <section
        aria-labelledby="login-title"
        className="w-full max-w-[400px] rounded-lg bg-glass p-(--space-8) shadow-overlay backdrop-blur-md"
      >
        <p className="text-caption text-ink-muted">Mini HRIS</p>
        <h1 id="login-title" className="mt-(--space-1) text-heading">
          เข้าสู่ระบบ
        </h1>
        <LoginForm demo={demo} />
        <p className="mt-(--space-6) text-body-sm text-ink-muted">
          ระบบสาธิต ใช้ข้อมูลสมมติ ไม่ใช่คำแนะนำทางภาษีหรือกฎหมาย
        </p>
      </section>
    </main>
  );
}
