"use client";

import { useActionState, useRef } from "react";
import { ActionForm, FormMessage } from "@/components/form";
import { initialFormState } from "@/components/form-state";
import { buttonDanger, buttonSecondary } from "@/components/ui";
import { cancelLeaveAction } from "./actions";

/** Cancel (or withdraw a draft) behind a confirmation dialog. The service re-checks every rule. */
export function CancelLeave({ id, summary, draft }: { id: string; summary: string; draft: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState(cancelLeaveAction.bind(null, id), initialFormState);
  const titleId = `cancel-${id}`;
  const verb = draft ? "ยกเลิกฉบับร่าง" : "ยกเลิกใบลา";

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={`${buttonSecondary} text-danger`}>
        ยกเลิก
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-lg bg-canvas p-(--space-6) text-left text-ink shadow-overlay backdrop:bg-navy/50"
      >
        <h2 id={titleId} className="text-title">
          {verb}
        </h2>
        <p className="mt-(--space-2) text-body">{summary}</p>
        <p className="mt-(--space-2) text-body-sm text-ink-muted">
          {draft ? "ฉบับร่างนี้จะไม่ถูกยื่น" : "วันลาที่กันไว้จะคืนเข้ายอดคงเหลือ"}
        </p>
        <ActionForm action={action} state={state} className="mt-(--space-4) space-y-(--space-4)">
          <FormMessage status={state.status} message={state.message} />
          <div className="flex justify-end gap-(--space-2)">
            <button type="button" onClick={() => dialog.current?.close()} className={buttonSecondary}>
              ไม่ยกเลิก
            </button>
            <button type="submit" disabled={pending} className={buttonDanger}>
              ยืนยันการยกเลิก
            </button>
          </div>
        </ActionForm>
      </dialog>
    </>
  );
}
