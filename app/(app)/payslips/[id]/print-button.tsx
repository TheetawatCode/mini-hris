"use client";

import { Icon } from "@/components/icons";
import { buttonPrimary } from "@/components/ui";

/** The browser lays out the Thai text and saves the PDF (docs/DECISIONS.md). */
export function PrintButton() {
  return (
    <div className="flex flex-col items-end gap-(--space-1) print:hidden">
      <button type="button" onClick={() => window.print()} className={buttonPrimary}>
        <Icon name="print" className="size-4" />
        พิมพ์ / บันทึกเป็น PDF
      </button>
      <p data-testid="print-note" className="max-w-[28rem] text-right text-caption text-ink-muted">
        ในหน้าต่างพิมพ์ แนะนำให้ปิด “Headers and footers” (Safari: “Print headers and footers”) เพื่อไม่ให้มีวันที่และชื่อเว็บติดมา
      </p>
    </div>
  );
}
