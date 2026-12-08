import { AppShell } from "@/components/app-shell";
import { formatDate } from "@/components/format";
import { requirePageUser } from "@/server/auth/page";
import { demoToday } from "@/server/clock";
import { logout } from "../login/actions";

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const actor = await requirePageUser();
  const demoDay = demoToday();
  return (
    <AppShell name={actor.name} role={actor.role} logout={logout} demoDate={demoDay && formatDate(demoDay)}>
      {children}
    </AppShell>
  );
}
