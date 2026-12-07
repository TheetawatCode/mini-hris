import { redirect } from "next/navigation";
import { requireUser, UnauthenticatedError } from "@/server/auth";
import { logout } from "./login/actions";

const ROLE_LABEL = { EMPLOYEE: "พนักงาน", MANAGER: "หัวหน้า", HR: "HR" } as const;

// Placeholder until the app shell and dashboard land (M2, M6).
export default async function HomePage() {
  const actor = await requireUser().catch((error: unknown) => {
    if (error instanceof UnauthenticatedError) redirect("/login");
    throw error;
  });

  return (
    <main className="mx-auto max-w-(--content-max) p-(--space-8)">
      <h1 className="text-heading">สวัสดี คุณ{actor.name}</h1>
      <p className="mt-(--space-2) text-ink-muted">บทบาท: {ROLE_LABEL[actor.role]}</p>
      <p className="mt-(--space-2) text-ink-muted">หน้าแดชบอร์ดอยู่ระหว่างพัฒนา</p>
      <form action={logout} className="mt-(--space-6)">
        <button
          type="submit"
          className="min-h-(--hit-min) rounded-sm border border-hairline px-(--space-4) text-body font-medium"
        >
          ออกจากระบบ
        </button>
      </form>
      <p className="mt-(--space-6) text-body-sm text-ink-muted">
        ระบบสาธิต ใช้ข้อมูลสมมติ ไม่ใช่คำแนะนำทางภาษีหรือกฎหมาย
      </p>
    </main>
  );
}
