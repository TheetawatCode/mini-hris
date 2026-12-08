import type { Metadata } from "next";
import { formatLeaveDays, formatLeaveRange } from "@/components/format";
import { Icon } from "@/components/icons";
import { MessageState } from "@/components/states";
import { LeaveStatusBadge } from "@/components/status-badge";
import { card, link } from "@/components/ui";
import { requirePageRole } from "@/server/auth/page";
import { getDb } from "@/server/db/client";
import { listApprovalQueue } from "@/server/services/leave";
import { Decision } from "./decision";

export const metadata: Metadata = { title: "อนุมัติใบลา · Mini HRIS" };

const DONE: Record<string, string> = { approved: "อนุมัติใบลาแล้ว", rejected: "บันทึกการไม่อนุมัติแล้ว" };

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const actor = await requirePageRole("MANAGER", "HR");
  const { done } = await searchParams;
  const queue = await listApprovalQueue(getDb(), actor);
  const notice = done ? DONE[done] : undefined;

  return (
    <div className="space-y-(--space-4)">
      <div aria-live="polite">
        {notice && (
          <p className="flex items-center gap-(--space-2) rounded-sm bg-success-tint px-(--space-3) py-(--space-2) text-body-sm text-success">
            <Icon name="check" className="size-4" />
            {notice}
          </p>
        )}
      </div>
      <p className="text-body-sm text-ink-muted">
        {actor.role === "HR" ? "ใบลารออนุมัติของพนักงานทุกคน ยกเว้นของคุณเอง" : "ใบลารออนุมัติของลูกทีมโดยตรง"} · {queue.length} รายการ
      </p>

      {queue.length === 0 ? (
        <MessageState icon="approve" title="ไม่มีใบลารออนุมัติ">
          ใบลาที่ลูกทีมยื่นเข้ามาจะแสดงที่นี่
        </MessageState>
      ) : (
        <ul className="space-y-(--space-3)">
          {queue.map((request) => {
            const range = formatLeaveRange(request.startDate, request.endDate, request.startHalf, request.endHalf);
            return (
              <li key={request.id} data-testid="approval-item" className={`${card} grid gap-(--space-3) md:grid-cols-[1fr_auto] md:items-start`}>
                <div className="space-y-(--space-1)">
                  <p className="flex flex-wrap items-center gap-(--space-2)">
                    <span className="text-title">{request.employeeName}</span>
                    <span className="font-mono text-caption text-ink-muted">{request.employeeCode}</span>
                    <LeaveStatusBadge status="PENDING" />
                  </p>
                  <p>
                    {request.typeName} · {range} ·{" "}
                    <span className="font-mono">{formatLeaveDays(request.workingDays)}</span>
                  </p>
                  <p className="text-body-sm text-ink-muted">เหตุผล: {request.reason}</p>
                  {request.attachmentName && (
                    <a
                      href={`/leave/${request.id}/attachment`}
                      className={`${link} inline-flex min-h-(--hit-min) items-center gap-(--space-1) text-body-sm`}
                    >
                      <Icon name="attachment" className="size-4" />
                      ดาวน์โหลดไฟล์แนบ ({request.attachmentName})
                    </a>
                  )}
                </div>
                {request.locked ? (
                  <p className="text-body-sm text-ink-muted">เดือนนี้ปิดรอบเงินเดือนแล้ว พิจารณาไม่ได้</p>
                ) : (
                  <Decision id={request.id} summary={`${request.employeeName} · ${request.typeName} ${range}`} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
