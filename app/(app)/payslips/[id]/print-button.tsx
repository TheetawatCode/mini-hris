"use client";

import { Icon } from "@/components/icons";
import { buttonPrimary } from "@/components/ui";

/** The browser lays out the Thai text and saves the PDF (docs/DECISIONS.md). */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={`${buttonPrimary} print:hidden`}>
      <Icon name="print" className="size-4" />
      พิมพ์ / บันทึกเป็น PDF
    </button>
  );
}
