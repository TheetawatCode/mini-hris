import type { Metadata } from "next";
import Link from "next/link";
import { formatDate, formatLeaveRange, formatPeriod } from "@/components/format";
import { LeaveDays } from "@/components/figure";
import { MessageState } from "@/components/states";
import { LeaveStatusBadge } from "@/components/status-badge";
import { SummaryCard, SummaryStrip } from "@/components/summary-strip";
import { card, link } from "@/components/ui";
import { formatBaht } from "@/domain/money";
import { injectFault } from "@/server/fault";
import { requirePageUser } from "@/server/auth/page";
import { businessToday } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { getDashboard } from "@/server/services/dashboard";

export const metadata: Metadata = { title: "หน้าแรก · Mini HRIS" };

const HALF = { MORNING: " (ครึ่งเช้า)", AFTERNOON: " (ครึ่งบ่าย)" } as const;
const cardLink = `${link} inline-flex min-h-(--hit-min) items-center`;
const row = "flex flex-wrap items-center justify-between gap-(--space-2) py-(--space-3)";

function Section({ id, title, more, children }: { id: string; title: string; more?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-(--space-2)">
      <div className="flex flex-wrap items-center justify-between gap-(--space-2)">
        <h2 id={id} className="text-title">
          {title}
        </h2>
        {more && (
          <Link href={more.href} className={cardLink}>
            {more.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export default async function DashboardPage() {
  const actor = await requirePageUser();
  await injectFault("dashboard");
  const today = businessToday();
  const data = await getDashboard(getDb(), actor, today);
  const { approvals, vacation, myLeave, latestPayslip } = data;

  return (
    <div className="space-y-(--space-6)">
      <p className="text-heading">สวัสดี คุณ{actor.name}</p>

      <SummaryStrip>
        {approvals && (
          <SummaryCard testId="summary-approvals" icon="approve" label="คำขอรออนุมัติ" value={`${approvals.length} รายการ`}>
            <Link href="/leave/approvals" className={cardLink}>
              ไปที่คิวอนุมัติ
            </Link>
          </SummaryCard>
        )}
        <SummaryCard testId="summary-on-leave" icon="calendar" label="ลาวันนี้" value={`${data.onLeaveCount} คน`}>
          {data.onLeave.length > 0 && (
            <p>
              {data.onLeave
                .slice(0, 3)
                .map((entry) => `${entry.name}${entry.half ? HALF[entry.half] : ""}`)
                .join(", ")}
              {data.onLeave.length > 3 && " และคนอื่น ๆ"}
            </p>
          )}
          <Link href="/calendar" className={cardLink}>
            ดูปฏิทิน
          </Link>
        </SummaryCard>
        <SummaryCard
          testId="summary-payday"
          icon="payroll"
          label="วันจ่ายเงินเดือนรอบถัดไป"
          value={data.nextPayday ? formatDate(data.nextPayday) : "ยังไม่กำหนด"}
        >
          <p>{data.nextPayday ? "วันทำงานสุดท้ายของเดือน" : "ยังไม่มีค่าตั้งต้นของปีถัดไป"}</p>
        </SummaryCard>
        {vacation && (
          <SummaryCard
            testId="summary-vacation"
            icon="leave"
            label="วันลาพักร้อนคงเหลือของฉัน"
            value={
              !vacation.active ? "–" : vacation.eligibleFrom ? "ยังไม่มีสิทธิ์" : <LeaveDays days={vacation.remaining ?? "0"} />
            }
          >
            <p>
              {!vacation.active ? (
                "ประเภทลานี้ถูกปิดใช้งาน"
              ) : vacation.eligibleFrom ? (
                `มีสิทธิ์ตั้งแต่ ${formatDate(vacation.eligibleFrom)}`
              ) : (
                <>
                  จากสิทธิ์ <LeaveDays days={vacation.entitlementDays} /> ปี {today.getUTCFullYear() + 543}
                </>
              )}
            </p>
          </SummaryCard>
        )}
      </SummaryStrip>

      {approvals && (
        <Section id="pending-title" title="รายการรออนุมัติ" more={{ href: "/leave/approvals", label: "พิจารณาทั้งหมด" }}>
          {approvals.length === 0 ? (
            <MessageState icon="approve" title="ไม่มีรายการรออนุมัติ" />
          ) : (
            <ul className={`${card} divide-y divide-hairline py-(--space-2)`}>
              {approvals.slice(0, 5).map((item) => (
                <li key={item.id} data-testid="dashboard-approval" className={row}>
                  <div>
                    <p className="font-medium">{item.employeeName}</p>
                    <p className="text-body-sm text-ink-muted">
                      {item.typeName} · {formatLeaveRange(item.startDate, item.endDate, item.startHalf, item.endHalf)} ·{" "}
                      <LeaveDays days={item.workingDays} />
                    </p>
                  </div>
                  <LeaveStatusBadge status="PENDING" />
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      <div className="grid gap-(--space-6) lg:grid-cols-[3fr_2fr] lg:items-start">
        <Section id="recent-title" title="ใบลาล่าสุด" more={{ href: "/leave", label: "ดูใบลาทั้งหมด" }}>
          {!myLeave || myLeave.length === 0 ? (
            <MessageState icon="leave" title="ยังไม่มีใบลา">
              ใบลาที่คุณยื่นจะแสดงที่นี่
            </MessageState>
          ) : (
            <ul className={`${card} divide-y divide-hairline py-(--space-2)`}>
              {myLeave.map((leave) => (
                <li key={leave.id} data-testid="dashboard-leave" className={row}>
                  <div>
                    <p className="font-medium">{leave.typeName}</p>
                    <p className="text-body-sm text-ink-muted">
                      {formatLeaveRange(leave.startDate, leave.endDate, leave.startHalf, leave.endHalf)} ·{" "}
                      <LeaveDays days={leave.workingDays} />
                    </p>
                  </div>
                  <LeaveStatusBadge status={leave.status} />
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="payslip-title" title="สลิปล่าสุด" more={{ href: "/payslips", label: "ดูสลิปทั้งหมด" }}>
          {!latestPayslip ? (
            <MessageState icon="payslip" title="ยังไม่มีสลิปเงินเดือน">
              สลิปจะแสดงเมื่อฝ่ายบุคคลปิดรอบแล้ว
            </MessageState>
          ) : (
            <div className={card} data-testid="dashboard-payslip">
              <p className="font-medium">{formatPeriod(latestPayslip.year, latestPayslip.month)}</p>
              <p className="flex items-baseline justify-between gap-(--space-2)">
                <span className="text-body-sm text-ink-muted">จ่ายสุทธิ</span>
                <span className="font-mono text-figure">{formatBaht(latestPayslip.netSatang)}</span>
              </p>
              <Link href={`/payslips/${latestPayslip.id}`} className={cardLink}>
                เปิดสลิป
              </Link>
            </div>
          )}
        </Section>
      </div>
    </div>
  );
}
