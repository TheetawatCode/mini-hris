import { requirePageRole } from "@/server/auth/page";

export default async function HrLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requirePageRole("HR");
  return children;
}
