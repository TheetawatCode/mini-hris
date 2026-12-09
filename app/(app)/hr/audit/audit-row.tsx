"use client";

import { useId, useState } from "react";
import type { AuditChange } from "@/components/audit-format";
import { Icon } from "@/components/icons";
import { buttonSecondary } from "@/components/ui";

const cell = "px-(--space-4) py-(--space-3) align-top";

type Props = { when: string; actor: string; action: string; subject: string; changes: AuditChange[] };

/** One audit entry; the button opens its before/after underneath. */
export function AuditRow({ when, actor, action, subject, changes }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <tr data-testid="audit-row" className="border-t border-hairline">
        <td className={`${cell} whitespace-nowrap`}>{when}</td>
        <td className={cell}>{actor}</td>
        <td className={`${cell} font-medium`}>{action}</td>
        <td className={cell}>{subject}</td>
        <td className={`${cell} text-right`}>
          <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)} className={buttonSecondary}>
            <Icon name="chevron" className={`size-4 ${open ? "rotate-180" : ""}`} />
            รายละเอียด
            <span className="sr-only">
              : {action} {subject} {when}
            </span>
          </button>
        </td>
      </tr>
      <tr id={id} hidden={!open} className="bg-surface">
        <td colSpan={5} className={cell}>
          <table data-testid="audit-changes" className="w-full rounded-sm bg-canvas text-left">
            <caption className="sr-only">ค่าก่อนและหลัง: {action}</caption>
            <thead className="text-caption text-ink-muted">
              <tr>
                <th scope="col" className={cell}>รายการ</th>
                <th scope="col" className={cell}>ก่อน</th>
                <th scope="col" className={cell}>หลัง</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((change) => (
                <tr key={change.key} className="border-t border-hairline">
                  <th scope="row" className={`${cell} font-medium`}>
                    {change.label}
                    {change.changed && <span className="block text-caption text-cobalt">เปลี่ยนแปลง</span>}
                  </th>
                  <td className={`${cell} break-words`}>{change.before ?? "—"}</td>
                  <td className={`${cell} break-words`}>{change.after ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </td>
      </tr>
    </>
  );
}
