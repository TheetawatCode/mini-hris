import { AppShell } from "@/components/app-shell";
import { requirePageUser } from "@/server/auth/page";
import { logout } from "../login/actions";

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const actor = await requirePageUser();
  return (
    <AppShell name={actor.name} role={actor.role} logout={logout}>
      {children}
    </AppShell>
  );
}
