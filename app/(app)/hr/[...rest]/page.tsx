import { notFound } from "next/navigation";
import { requirePageRole } from "@/server/auth/page";

// So that any /hr/* address answers 403 to non-HR, including pages that do not exist yet.
export default async function UnknownHrPage() {
  await requirePageRole("HR");
  notFound();
}
