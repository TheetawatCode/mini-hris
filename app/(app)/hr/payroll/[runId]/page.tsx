import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LeaveDays } from "@/components/figure";
import { formatPeriod } from "@/components/format";
import { Icon } from "@/components/icons";
import { MessageState } from "@/components/states";
import { PayrollStatusBadge } from "@/components/status-badge";
import { card, link } from "@/components/ui";
import { formatBaht } from "@/domain/money";
import { requirePageRole } from "@/server/auth/page";
import { getDb } from "@/server/db/client";
import { NotFoundError } from "@/server/services/errors";
import { getRunDetail } from "@/server/services/payroll";
import { RunStepButton } from "../run-buttons";

export const metadata: Metadata = { title: "รายละเอียดรอบเงินเดือน · Mini HRIS" };

/**
 * Server Actions take the page's maxDuration (Next docs, route-segment-config/maxDuration). The payroll
 * steps run here: a calculate is ~0.1 s next to the Neon database (sin1) and ~3 s at a 230 ms round trip,
 * inside PAYROLL_TRANSACTION.timeout (20 s). 60 s is under the Vercel Hobby ceiling of 300 s, and a hung
 * request fails in a minute instead of five. tests/max-duration.test.ts checks these numbers agree.
 */
export const maxDuration = 60;

const DONE: Record<string, string> = {
  created: "สร้างรอบแล้ว กด \"คำนวณ\" เพื่อสร้างสลิปของทุกคน",
  calculate: "คำนวณแล้ว ตรวจตารางและคำเตือน แล้วให้ HR อีกคนอนุมัติ",
  approve: "อนุมัติแล้ว ปิดรอบเพื่อออกสลิปให้พนักงาน",
  lock: "ปิดรอบแล้ว พนักงานดูสลิปของตัวเองได้",
};

const at = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" });

const cell = "px-(--space-2) py-(--space-2) first:pl-(--space-4) last:pr-(--space-4)";
const money = `${cell} text-right font-mono whitespace-nowrap`;

export default async function PayrollRunPage({
  params,
  searchParams,
}: {
  params: Promise<{ runId: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const actor = await requirePageRole("HR");
  const [{ runId }, { done }] = await Promise.all([params, searchParams]);
  const detail = await getRunDetail(getDb(), actor, runId).catch((error: unknown) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const { run, payslips, totals, warnings, actions } = detail;
  const period = formatPeriod(run.year, run.month);
  const notice = done ? DONE[done] : undefined;

  return (
    <div className="space-y-(--space-6)">
      <Link href="/hr/payroll" className={`${link} inline-flex min-h-(--hit-min) items-center gap-(--space-1)`}>
        <Icon name="chevron" className="size-4 rotate-90" />
        รอบเงินเดือนทั้งหมด
      </Link>

      <div aria-live="polite">
        {notice && (
          <p className="flex items-center gap-(--space-2) rounded-sm bg-success-tint px-(--space-3) py-(--space-2) text-body-sm text-success">
            <Icon name="check" className="size-4" />
            {notice}
          </p>
        )}
      </div>

      <section aria-labelledby="run-title" className={`${card} flex flex-wrap items-start justify-between gap-(--space-4)`}>
        <div className="space-y-(--space-1)">
          <h2 id="run-title" className="flex flex-wrap items-center gap-(--space-3) text-heading">
            รอบ{period}
            <PayrollStatusBadge status={run.status} />
          </h2>
          <dl className="grid gap-x-(--space-4) text-body-sm text-ink-muted sm:grid-cols-[auto_1fr]">
            {run.calculatedBy && run.calculatedAt && (
              <>
                <dt>คำนวณล่าสุดโดย</dt>
                <dd>
                  {run.calculatedBy} · {at.format(run.calculatedAt)}
                </dd>
              </>
            )}
            {run.approvedBy && run.approvedAt && (
              <>
                <dt>อนุมัติโดย</dt>
                <dd>
                  {run.approvedBy} · {at.format(run.approvedAt)}
                </dd>
              </>
            )}
            {run.lockedAt && (
              <>
                <dt>ปิดรอบเมื่อ</dt>
                <dd>{at.format(run.lockedAt)}</dd>
              </>
            )}
          </dl>
        </div>
        <div className="flex flex-wrap items-start gap-(--space-2)" data-testid="run-actions">
          {actions.calculate && (
            <RunStepButton runId={run.id} step="calculate" label={run.status === "DRAFT" ? "คำนวณ" : "คำนวณใหม่"} primary={run.status === "DRAFT"} />
          )}
          {actions.approve && <RunStepButton runId={run.id} step="approve" label="อนุมัติ" primary />}
          {actions.lock && <RunStepButton runId={run.id} step="lock" label="ปิดรอบ" primary />}
        </div>
        {actions.approveBlocked && (
          <p className="flex w-full items-center gap-(--space-2) rounded-sm bg-surface px-(--space-3) py-(--space-2) text-body-sm text-ink-muted">
            <Icon name="alert" className="size-4 shrink-0" />
            {actions.approveBlocked}
          </p>
        )}
      </section>

      {warnings.length > 0 && (
        <section aria-labelledby="warnings-title" className="space-y-(--space-3) rounded-md border border-hairline bg-warning-tint p-(--space-4)">
          <h2 id="warnings-title" className="flex items-center gap-(--space-2) text-title text-warning">
            <Icon name="alert" className="size-5" />
            คำเตือนก่อนอนุมัติ ({warnings.length})
          </h2>
          <ul className="space-y-(--space-3)">
            {warnings.map((warning) => (
              <li key={warning.kind} data-testid={`warning-${warning.kind}`} className="text-body-sm text-ink">
                <p className="font-medium">{warning.message}</p>
                <ul className="mt-(--space-1) list-disc pl-(--space-6)">
                  {warning.people.map((person) => (
                    <li key={person.code}>
                      {person.code} {person.name} · {person.detail}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="slips-title" className="space-y-(--space-3)">
        <h2 id="slips-title" className="text-heading">
          สรุปรายคน
        </h2>
        {payslips.length === 0 ? (
          <MessageState icon="payslip" title="ยังไม่มีสลิปในรอบนี้">
            กด &quot;คำนวณ&quot; เพื่อสร้างสลิปของพนักงานทุกคนที่ทำงานในเดือนนี้
          </MessageState>
        ) : (
          <div role="region" aria-label={`ตารางสรุปรอบ${period}`} tabIndex={0} className="overflow-x-auto rounded-md border border-hairline bg-canvas shadow-card">
            <table className="w-full min-w-[920px] text-left text-body-sm">
              <thead className="bg-surface text-caption text-ink-muted">
                <tr>
                  <th scope="col" className={cell}>พนักงาน</th>
                  <th scope="col" className={`${cell} text-right`}>เงินเดือนฐาน</th>
                  <th scope="col" className={`${cell} text-right`}>หักลาไม่รับค่าจ้าง</th>
                  <th scope="col" className={`${cell} text-right`}>เงินได้</th>
                  <th scope="col" className={`${cell} text-right`}>ประกันสังคม</th>
                  <th scope="col" className={`${cell} text-right`}>ภาษีหัก ณ ที่จ่าย</th>
                  <th scope="col" className={`${cell} text-right`}>จ่ายสุทธิ</th>
                </tr>
              </thead>
              <tbody>
                {payslips.map((slip) => (
                  <tr key={slip.id} data-testid="payslip-row" data-code={slip.code} className="border-t border-hairline">
                    <th scope="row" className={`${cell} font-normal`}>
                      <Link href={`/payslips/${slip.id}`} className={`${link} inline-flex min-h-(--hit-min) items-center`}>
                        {slip.code} {slip.name}
                      </Link>
                      <span className="block text-caption text-ink-muted">{slip.department}</span>
                    </th>
                    <td className={money}>{formatBaht(slip.baseSalarySatang)}</td>
                    <td className={money} data-col="unpaid">
                      {slip.unpaidDays === "0.0" ? (
                        <>
                          <span aria-hidden="true">–</span>
                          <span className="sr-only">ไม่มี</span>
                        </>
                      ) : (
                        <>
                          {formatBaht(slip.unpaidDeductionSatang)}
                          <span className="block font-sans text-caption text-ink-muted">
                            <LeaveDays days={slip.unpaidDays} />
                          </span>
                        </>
                      )}
                    </td>
                    <td className={money} data-col="gross">{formatBaht(slip.grossSatang)}</td>
                    <td className={money} data-col="sso">{formatBaht(slip.ssoSatang)}</td>
                    <td className={money} data-col="wht">{formatBaht(slip.whtSatang)}</td>
                    <td className={`${money} font-medium`} data-col="net">{formatBaht(slip.netSatang)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-hairline bg-surface font-medium">
                <tr data-testid="totals-row">
                  <th scope="row" className={cell}>
                    รวม {payslips.length} คน
                  </th>
                  <td className={money}>{formatBaht(totals.baseSalarySatang)}</td>
                  <td className={money}>{formatBaht(totals.unpaidDeductionSatang)}</td>
                  <td className={money} data-col="gross">{formatBaht(totals.grossSatang)}</td>
                  <td className={money} data-col="sso">{formatBaht(totals.ssoSatang)}</td>
                  <td className={money} data-col="wht">{formatBaht(totals.whtSatang)}</td>
                  <td className={money} data-col="net">{formatBaht(totals.netSatang)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
