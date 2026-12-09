import type { Metadata } from "next";
import Link from "next/link";
import { formatPeriod } from "@/components/format";
import { Icon } from "@/components/icons";
import { MessageState } from "@/components/states";
import { PayrollStatusBadge } from "@/components/status-badge";
import { card, link } from "@/components/ui";
import { formatBaht } from "@/domain/money";
import { requirePageRole } from "@/server/auth/page";
import { businessToday } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { listRuns } from "@/server/services/payroll";
import { CreateRunButton } from "./run-buttons";

export const metadata: Metadata = { title: "รอบเงินเดือน · Mini HRIS" };

/**
 * Server Actions take the page's maxDuration (Next docs, route-segment-config/maxDuration). The payroll
 * steps run here: a calculate is ~0.1 s next to the Neon database (sin1) and ~3 s at a 230 ms round trip,
 * inside PAYROLL_TRANSACTION.timeout (20 s). 60 s is under the Vercel Hobby ceiling of 300 s, and a hung
 * request fails in a minute instead of five. tests/max-duration.test.ts checks these numbers agree.
 */
export const maxDuration = 60;

const cell = "px-(--space-4) py-(--space-3)";

export default async function PayrollRunsPage() {
  const actor = await requirePageRole("HR");
  const { runs, next } = await listRuns(getDb(), actor, businessToday());

  return (
    <div className="space-y-(--space-6)">
      <section aria-labelledby="next-title" className={`${card} flex flex-wrap items-center justify-between gap-(--space-4)`}>
        <div>
          <h2 id="next-title" className="text-title">
            รอบถัดไป
          </h2>
          <p className="text-body-sm text-ink-muted">
            {next.period
              ? `${formatPeriod(next.period.year, next.period.month)} · รันเรียงเดือน คำนวณแล้วให้ HR อีกคนอนุมัติ`
              : next.blocked}
          </p>
        </div>
        {next.period && <CreateRunButton label={`สร้างรอบ${formatPeriod(next.period.year, next.period.month)}`} />}
      </section>

      <section aria-labelledby="runs-title" className="space-y-(--space-3)">
        <h2 id="runs-title" className="text-heading">
          รอบเงินเดือนทั้งหมด
        </h2>
        {runs.length === 0 ? (
          <MessageState icon="payroll" title="ยังไม่มีรอบเงินเดือน">
            สร้างรอบแรกของปีจากปุ่มด้านบน
          </MessageState>
        ) : (
          <div role="region" aria-label="ตารางรอบเงินเดือน" tabIndex={0} className="overflow-x-auto rounded-md border border-hairline bg-canvas shadow-card">
            <table className="w-full min-w-[720px] text-left text-body-sm">
              <thead className="bg-surface text-caption text-ink-muted">
                <tr>
                  <th scope="col" className={cell}>งวด</th>
                  <th scope="col" className={cell}>สถานะ</th>
                  <th scope="col" className={`${cell} text-right`}>พนักงาน</th>
                  <th scope="col" className={`${cell} text-right`}>รวมเงินได้</th>
                  <th scope="col" className={`${cell} text-right`}>รวมจ่ายสุทธิ</th>
                  <th scope="col" className={cell}>
                    <span className="sr-only">รายละเอียด</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id} data-testid="run-row" className="border-t border-hairline">
                    <th scope="row" className={`${cell} font-medium`}>
                      {formatPeriod(run.year, run.month)}
                    </th>
                    <td className={cell}>
                      <PayrollStatusBadge status={run.status} />
                    </td>
                    <td className={`${cell} text-right font-mono`}>{run.headcount} คน</td>
                    <td className={`${cell} text-right font-mono`}>{formatBaht(run.grossSatang)}</td>
                    <td className={`${cell} text-right font-mono`}>{formatBaht(run.netSatang)}</td>
                    <td className={`${cell} text-right`}>
                      <Link
                        href={`/hr/payroll/${run.id}`}
                        className={`${link} inline-flex min-h-(--hit-min) items-center gap-(--space-1)`}
                      >
                        ดูรายละเอียด<span className="sr-only">รอบ{formatPeriod(run.year, run.month)}</span>
                        <Icon name="chevron" className="size-4 -rotate-90" />
                      </Link>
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
