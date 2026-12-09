import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDate, formatLeaveDays, formatPeriod } from "@/components/format";
import { Icon } from "@/components/icons";
import { link } from "@/components/ui";
import { formatBaht } from "@/domain/money";
import { requirePageUser } from "@/server/auth/page";
import { getDb } from "@/server/db/client";
import { NotFoundError } from "@/server/services/errors";
import { getPayslip } from "@/server/services/payroll";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "สลิปเงินเดือน · Mini HRIS" };

type LineProps = { label: string; amount: number; minus?: boolean; strong?: boolean; testId?: string; oneLine?: boolean };

/** `oneLine`: the label never breaks; when label and amount do not fit side by side, the amount drops below. */
function Line({ label, amount, minus, strong, testId, oneLine }: LineProps) {
  return (
    <div
      className={`flex items-baseline justify-between gap-x-(--space-4) py-(--space-2) ${oneLine ? "flex-wrap" : ""} ${strong ? "border-t border-hairline font-medium" : ""}`}
    >
      <dt className={oneLine ? "whitespace-nowrap" : undefined}>{label}</dt>
      <dd className="ml-auto whitespace-nowrap text-right font-mono" data-testid={testId}>
        {minus && amount > 0 ? "− " : ""}
        {formatBaht(amount)}
      </dd>
    </div>
  );
}

export default async function PayslipPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePageUser();
  const { id } = await params;
  const slip = await getPayslip(getDb(), actor, id).catch((error: unknown) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const period = formatPeriod(slip.period.year, slip.period.month);
  const unpaid = slip.unpaidDays !== "0.0";

  return (
    <div className="space-y-(--space-4)">
      <div className="flex flex-wrap items-center justify-between gap-(--space-3) print:hidden">
        <Link href="/payslips" className={`${link} inline-flex min-h-(--hit-min) items-center gap-(--space-1)`}>
          <Icon name="chevron" className="size-4 rotate-90" />
          สลิปของฉัน
        </Link>
        <PrintButton />
      </div>

      {!slip.final && (
        <p className="flex items-center gap-(--space-2) rounded-sm bg-warning-tint px-(--space-3) py-(--space-2) text-body-sm text-warning">
          <Icon name="alert" className="size-4" />
          ฉบับร่าง: รอบนี้ยังไม่ปิด ตัวเลขอาจเปลี่ยนเมื่อคำนวณใหม่
        </p>
      )}

      <article
        aria-labelledby="payslip-title"
        data-testid="payslip"
        className="mx-auto max-w-[800px] overflow-hidden rounded-md border border-hairline bg-canvas shadow-card print:max-w-none print:break-inside-avoid print:rounded-none print:shadow-none"
      >
        <header className="flex flex-wrap items-end justify-between gap-(--space-2) bg-navy px-(--space-6) py-(--space-4) text-on-navy">
          <div>
            <p className="text-caption text-on-navy-muted">บริษัทสาธิต Mini HRIS</p>
            <h2 id="payslip-title" className="text-heading">
              สลิปเงินเดือน
            </h2>
          </div>
          <p className="text-right text-body-sm">
            งวด {period}
            <span className="block text-caption text-on-navy-muted" data-testid="payslip-dates">
              {formatDate(slip.period.first)} – {formatDate(slip.period.last)}
            </span>
          </p>
        </header>

        <dl className="grid gap-x-(--space-6) gap-y-(--space-1) border-b border-hairline px-(--space-6) py-(--space-4) text-body-sm sm:grid-cols-2 print:grid-cols-2">
          <div className="flex gap-(--space-2)">
            <dt className="text-ink-muted">ชื่อ</dt>
            <dd className="font-medium">{slip.employee.name}</dd>
          </div>
          <div className="flex gap-(--space-2)">
            <dt className="text-ink-muted">รหัสพนักงาน</dt>
            <dd className="font-mono">{slip.employee.code}</dd>
          </div>
          <div className="flex gap-(--space-2)">
            <dt className="text-ink-muted">แผนก</dt>
            <dd>{slip.employee.department}</dd>
          </div>
          <div className="flex gap-(--space-2)">
            <dt className="text-ink-muted">ตำแหน่ง</dt>
            <dd>{slip.employee.position}</dd>
          </div>
        </dl>

        <div className="grid gap-(--space-6) px-(--space-6) py-(--space-4) sm:grid-cols-2 print:grid-cols-2">
          <section aria-labelledby="earnings-title">
            <h3 id="earnings-title" className="text-title">
              รายได้
            </h3>
            <dl className="text-body-sm">
              <Line label="เงินเดือน" amount={slip.baseSalarySatang} />
              {unpaid && <Line label={`หักลาไม่รับค่าจ้าง ${formatLeaveDays(slip.unpaidDays)}`} amount={slip.unpaidDeductionSatang} minus />}
              <Line label="รวมเงินได้" amount={slip.grossSatang} strong testId="payslip-gross" />
            </dl>
          </section>
          <section aria-labelledby="deductions-title">
            <h3 id="deductions-title" className="text-title">
              รายการหัก
            </h3>
            <dl className="text-body-sm">
              <Line label={slip.employee.ssoEnrolled ? "ประกันสังคม" : "ประกันสังคม (ไม่ได้เข้า ม.33)"} amount={slip.ssoSatang} testId="payslip-sso" />
              <Line label="ภาษีหัก ณ ที่จ่าย" amount={slip.whtSatang} testId="payslip-wht" />
              <Line label="รวมรายการหัก" amount={slip.deductionsSatang} strong />
            </dl>
          </section>
        </div>

        <div className="mx-(--space-6) flex flex-wrap items-baseline justify-between gap-(--space-2) rounded-sm bg-cobalt-tint px-(--space-4) py-(--space-3)">
          <p className="text-title">เงินได้สุทธิ</p>
          <p className="font-mono text-heading text-cobalt" data-testid="payslip-net">
            {formatBaht(slip.netSatang)}
          </p>
        </div>

        <section aria-labelledby="ytd-title" className="px-(--space-6) py-(--space-4)">
          <h3 id="ytd-title" className="text-title">
            ยอดสะสมตั้งแต่ต้นปีถึงงวดนี้
          </h3>
          <dl className="grid text-body-sm sm:grid-cols-3 sm:gap-(--space-6) print:grid-cols-3 print:gap-(--space-6)">
            <Line oneLine label="เงินได้สะสม" amount={slip.ytd.grossSatang} testId="payslip-ytd-gross" />
            <Line oneLine label="ประกันสังคมสะสม" amount={slip.ytd.ssoSatang} testId="payslip-ytd-sso" />
            <Line oneLine label="ภาษีสะสม" amount={slip.ytd.whtSatang} testId="payslip-ytd-wht" />
          </dl>
        </section>

        <p className="border-t border-hairline px-(--space-6) py-(--space-3) text-caption text-ink-muted">
          ระบบสาธิต ใช้ข้อมูลสมมติ ไม่ใช่คำแนะนำทางภาษีหรือกฎหมาย
        </p>
      </article>
    </div>
  );
}
