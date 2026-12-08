import type { Metadata } from "next";
import Link from "next/link";
import { formatDate, formatLeaveDays, formatLeaveRange } from "@/components/format";
import { Icon } from "@/components/icons";
import { MessageState } from "@/components/states";
import { LeaveStatusBadge } from "@/components/status-badge";
import { buttonPrimary, card, link } from "@/components/ui";
import { requirePageUser } from "@/server/auth/page";
import { businessToday } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { type BalanceRow, listMyLeave } from "@/server/services/leave";
import { CancelLeave } from "./cancel-leave";

export const metadata: Metadata = { title: "ใบลาของฉัน · Mini HRIS" };

const SAVED: Record<string, string> = {
  submitted: "ยื่นใบลาแล้ว รอหัวหน้าอนุมัติ",
  draft: "บันทึกฉบับร่างแล้ว ยังไม่ได้ยื่น",
  cancelled: "ยกเลิกใบลาแล้ว",
};

function Balance({ row, year }: { row: BalanceRow; year: number }) {
  return (
    <li className={`${card} space-y-(--space-1)`} data-testid={`balance-${row.code}`}>
      <p className="text-body-sm font-medium text-ink-muted">{row.nameTh}</p>
      {row.eligibleFrom ? (
        <>
          <p className="text-title">ยังไม่มีสิทธิ์</p>
          <p className="text-body-sm text-ink-muted">มีสิทธิ์ตั้งแต่ {formatDate(row.eligibleFrom)}</p>
        </>
      ) : row.remaining === null ? (
        <>
          <p className="text-title">ไม่จำกัดวัน</p>
          <p className="text-body-sm text-ink-muted">ใช้ไปปี {year + 543}: <span className="font-mono">{formatLeaveDays(row.used)}</span></p>
        </>
      ) : (
        <>
          <p className="text-title">
            คงเหลือ <span className="font-mono">{formatLeaveDays(row.remaining)}</span>
          </p>
          <p className="text-body-sm text-ink-muted">
            จากสิทธิ์ <span className="font-mono">{row.entitlementDays} วัน</span> · ใช้และรออนุมัติ{" "}
            <span className="font-mono">{formatLeaveDays(row.used)}</span>
          </p>
        </>
      )}
    </li>
  );
}

export default async function LeavePage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const actor = await requirePageUser();
  const { saved } = await searchParams;
  const { requests, balances, year } = await listMyLeave(getDb(), actor, businessToday());
  const notice = saved ? SAVED[saved] : undefined;

  return (
    <div className="space-y-(--space-6)">
      <div aria-live="polite">
        {notice && (
          <p className="flex items-center gap-(--space-2) rounded-sm bg-success-tint px-(--space-3) py-(--space-2) text-body-sm text-success">
            <Icon name="check" className="size-4" />
            {notice}
          </p>
        )}
      </div>

      <section aria-labelledby="balance-title" className="space-y-(--space-3)">
        <div className="flex flex-wrap items-center justify-between gap-(--space-3)">
          <h2 id="balance-title" className="text-heading">
            ยอดวันลาปี {year + 543}
          </h2>
          <Link href="/leave/new" className={buttonPrimary}>
            <Icon name="plus" className="size-4" />
            ยื่นใบลา
          </Link>
        </div>
        <ul className="grid gap-(--space-3) sm:grid-cols-2 lg:grid-cols-4">
          {balances.map((row) => (
            <Balance key={row.leaveTypeId} row={row} year={year} />
          ))}
        </ul>
      </section>

      <section aria-labelledby="requests-title" className="space-y-(--space-3)">
        <h2 id="requests-title" className="text-heading">
          ใบลาของฉัน
        </h2>
        {requests.length === 0 ? (
          <MessageState
            icon="leave"
            title="ยังไม่มีใบลา"
            action={
              <Link href="/leave/new" className={link}>
                ยื่นใบลาใบแรก
              </Link>
            }
          >
            ใบลาที่ยื่นหรือบันทึกร่างไว้จะแสดงที่นี่
          </MessageState>
        ) : (
          <div
            role="region"
            aria-label="ตารางใบลาของฉัน"
            tabIndex={0}
            className="overflow-x-auto rounded-md border border-hairline bg-canvas shadow-card"
          >
            <table className="w-full min-w-[760px] text-left text-body-sm">
              <thead className="bg-surface text-caption text-ink-muted">
                <tr>
                  <th scope="col" className="px-(--space-4) py-(--space-3)">ประเภท</th>
                  <th scope="col" className="px-(--space-4) py-(--space-3)">วันที่ลา</th>
                  <th scope="col" className="px-(--space-4) py-(--space-3) text-right">จำนวน</th>
                  <th scope="col" className="px-(--space-4) py-(--space-3)">สถานะ</th>
                  <th scope="col" className="px-(--space-4) py-(--space-3)">
                    <span className="sr-only">การจัดการ</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => (
                  <tr key={request.id} data-testid="leave-row" className="border-t border-hairline align-top">
                    <td className="px-(--space-4) py-(--space-3)">
                      {request.typeName}
                      <span className="block text-caption text-ink-muted">{request.reason}</span>
                    </td>
                    <td className="px-(--space-4) py-(--space-3)">
                      {formatLeaveRange(request.startDate, request.endDate, request.startHalf, request.endHalf)}
                    </td>
                    <td className="px-(--space-4) py-(--space-3) text-right font-mono">
                      {formatLeaveDays(request.workingDays)}
                    </td>
                    <td className="px-(--space-4) py-(--space-3)">
                      <LeaveStatusBadge status={request.status} />
                      {request.approverName && request.status !== "CANCELLED" && (
                        <span className="block text-caption text-ink-muted">โดย {request.approverName}</span>
                      )}
                      {request.status === "REJECTED" && request.decisionNote && (
                        <span className="block text-caption text-ink-muted">เหตุผล: {request.decisionNote}</span>
                      )}
                      {request.locked && (
                        <span className="block text-caption text-ink-muted">ปิดรอบเงินเดือนแล้ว</span>
                      )}
                    </td>
                    <td className="px-(--space-4) py-(--space-2)">
                      <div className="flex flex-wrap items-center justify-end gap-(--space-2)">
                        {request.attachmentName && (
                          <a
                            href={`/leave/${request.id}/attachment`}
                            className={`${link} inline-flex min-h-(--hit-min) items-center gap-(--space-1)`}
                          >
                            <Icon name="attachment" className="size-4" />
                            ไฟล์แนบ
                          </a>
                        )}
                        {request.editable && (
                          <Link
                            href={`/leave/new?id=${request.id}`}
                            className={`${link} inline-flex min-h-(--hit-min) items-center`}
                          >
                            แก้ไขร่าง
                          </Link>
                        )}
                        {request.cancellable && (
                          <CancelLeave
                            id={request.id}
                            summary={`${request.typeName} ${formatLeaveRange(request.startDate, request.endDate, request.startHalf, request.endHalf)}`}
                            draft={request.status === "DRAFT"}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
