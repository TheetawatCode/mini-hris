import type { Metadata } from "next";
import Link from "next/link";
import { formatPeriod } from "@/components/format";
import { Icon } from "@/components/icons";
import { MessageState } from "@/components/states";
import { link } from "@/components/ui";
import { formatBaht } from "@/domain/money";
import { requirePageUser } from "@/server/auth/page";
import { getDb } from "@/server/db/client";
import { listMyPayslips } from "@/server/services/payroll";

export const metadata: Metadata = { title: "สลิปเงินเดือน · Mini HRIS" };

const cell = "px-(--space-4) py-(--space-3)";

export default async function PayslipsPage() {
  const actor = await requirePageUser();
  const slips = await listMyPayslips(getDb(), actor);

  return (
    <section aria-labelledby="payslips-title" className="space-y-(--space-3)">
      <h2 id="payslips-title" className="text-heading">
        สลิปเงินเดือนของฉัน
      </h2>
      {slips.length === 0 ? (
        <MessageState icon="payslip" title="ยังไม่มีสลิปเงินเดือน">
          สลิปจะแสดงที่นี่เมื่อฝ่ายบุคคลปิดรอบเงินเดือนแล้ว
        </MessageState>
      ) : (
        <div role="region" aria-label="ตารางสลิปเงินเดือนของฉัน" tabIndex={0} className="overflow-x-auto rounded-md border border-hairline bg-canvas shadow-card">
          <table className="w-full min-w-[560px] text-left text-body-sm">
            <thead className="bg-surface text-caption text-ink-muted">
              <tr>
                <th scope="col" className={cell}>งวด</th>
                <th scope="col" className={`${cell} text-right`}>เงินได้</th>
                <th scope="col" className={`${cell} text-right`}>จ่ายสุทธิ</th>
                <th scope="col" className={cell}>
                  <span className="sr-only">ดูสลิป</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {slips.map((slip) => (
                <tr key={slip.id} data-testid="my-payslip-row" className="border-t border-hairline">
                  <th scope="row" className={`${cell} font-medium`}>
                    {formatPeriod(slip.year, slip.month)}
                  </th>
                  <td className={`${cell} text-right font-mono`}>{formatBaht(slip.grossSatang)}</td>
                  <td className={`${cell} text-right font-mono`}>{formatBaht(slip.netSatang)}</td>
                  <td className={`${cell} text-right`}>
                    <Link
                      href={`/payslips/${slip.id}`}
                      className={`${link} inline-flex min-h-(--hit-min) items-center gap-(--space-1)`}
                    >
                      ดูสลิป<span className="sr-only">{formatPeriod(slip.year, slip.month)}</span>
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
  );
}
