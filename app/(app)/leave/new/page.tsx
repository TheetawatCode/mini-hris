import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePageUser } from "@/server/auth/page";
import { businessToday } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { NotFoundError } from "@/server/services/errors";
import { getDraft, getLeaveFormData } from "@/server/services/leave";
import { LeaveForm } from "./leave-form";

export const metadata: Metadata = { title: "ยื่นใบลา · Mini HRIS" };

/** New request, or `?id=` to continue a draft. */
export default async function NewLeavePage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const actor = await requirePageUser();
  const { id } = await searchParams;
  const today = businessToday();
  const [{ types }, draft] = await Promise.all([
    getLeaveFormData(getDb(), actor, today),
    id
      ? getDraft(getDb(), actor, id).catch((error: unknown) => {
          if (error instanceof NotFoundError) notFound();
          throw error;
        })
      : null,
  ]);

  return (
    <LeaveForm
      draft={draft}
      types={types.map((type) => ({
        id: type.leaveTypeId,
        nameTh: type.nameTh,
        paid: type.paid,
        remaining: type.remaining,
        eligibleFrom: type.eligibleFrom?.toISOString().slice(0, 10) ?? null,
        requiresAttachmentAfterDays: type.requiresAttachmentAfterDays,
      }))}
    />
  );
}
