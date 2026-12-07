import { card } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";

// Placeholder until the dashboard (M6).
export default async function HomePage() {
  const actor = await requirePageUser();

  return (
    <div className={card}>
      <h2 className="text-heading">สวัสดี คุณ{actor.name}</h2>
      <p className="mt-(--space-2) text-ink-muted">หน้าแดชบอร์ดอยู่ระหว่างพัฒนา</p>
    </div>
  );
}
