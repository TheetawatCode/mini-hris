"use client";

import { useActionState, useRef } from "react";
import { ActionForm, DateField, FormMessage } from "@/components/form";
import { buttonDanger, buttonSecondary } from "@/components/ui";
import { endEmploymentAction } from "./actions";
import { initialFormState } from "@/components/form-state";

type Props = { employeeId: string; name: string; today: string; reports: number };

/** Soft delete behind a confirmation dialog. The page hides this once an end date exists. */
export function EndEmployment({ employeeId, name, today, reports }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState(endEmploymentAction.bind(null, employeeId), initialFormState);

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={`${buttonSecondary} text-danger`}>
        บันทึกการพ้นสภาพ
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="end-title"
        className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-lg bg-canvas p-(--space-6) text-ink shadow-overlay backdrop:bg-navy/50"
      >
        <h2 id="end-title" className="text-title">
          บันทึกการพ้นสภาพ: {name}
        </h2>
        <p className="mt-(--space-2) text-body-sm text-ink-muted">
          ข้อมูลและประวัติยังเก็บไว้ หลังวันสุดท้ายของการทำงาน พนักงานจะเข้าสู่ระบบไม่ได้
        </p>
        {reports > 0 && (
          <p className="mt-(--space-2) rounded-sm bg-warning-tint px-(--space-3) py-(--space-2) text-body-sm text-warning">
            มีลูกทีมโดยตรง {reports} คน กรุณากำหนดหัวหน้าใหม่ให้ลูกทีม
          </p>
        )}
        <ActionForm action={action} state={state} className="mt-(--space-4) space-y-(--space-4)">
          <DateField label="วันสุดท้ายของการทำงาน" name="endDate" error={state.fieldErrors.endDate} defaultValue={today} />
          <FormMessage status={state.status} message={state.message} />
          <div className="flex justify-end gap-(--space-2)">
            <button type="button" onClick={() => dialog.current?.close()} className={buttonSecondary}>
              ยกเลิก
            </button>
            <button type="submit" disabled={pending} className={buttonDanger}>
              ยืนยัน
            </button>
          </div>
        </ActionForm>
      </dialog>
    </>
  );
}
