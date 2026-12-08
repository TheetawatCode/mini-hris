"use client";

import { useActionState, useRef } from "react";
import { ActionForm, Field, FormMessage } from "@/components/form";
import { initialFormState } from "@/components/form-state";
import { buttonDanger, buttonPrimary, buttonSecondary } from "@/components/ui";
import { decideLeaveAction } from "../actions";

/** Approve in one click; reject through a dialog that needs a reason (checked on the server). */
export function Decision({ id, summary }: { id: string; summary: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [approveState, approve, approving] = useActionState(decideLeaveAction.bind(null, id), initialFormState);
  const [rejectState, reject, rejecting] = useActionState(decideLeaveAction.bind(null, id), initialFormState);
  const titleId = `reject-${id}`;

  return (
    <div className="space-y-(--space-2)">
      <div className="flex flex-wrap gap-(--space-2) md:justify-end">
        <button type="button" onClick={() => dialog.current?.showModal()} className={`${buttonSecondary} text-danger`}>
          ไม่อนุมัติ
        </button>
        <ActionForm action={approve} state={approveState}>
          <input type="hidden" name="decision" value="approve" />
          <button type="submit" disabled={approving} className={buttonPrimary} aria-label={`อนุมัติ: ${summary}`}>
            อนุมัติ
          </button>
        </ActionForm>
      </div>
      <FormMessage status={approveState.status} message={approveState.message} />

      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-lg bg-canvas p-(--space-6) text-ink shadow-overlay backdrop:bg-navy/50"
      >
        <h2 id={titleId} className="text-title">
          ไม่อนุมัติใบลา
        </h2>
        <p className="mt-(--space-2) text-body-sm text-ink-muted">{summary}</p>
        <ActionForm action={reject} state={rejectState} className="mt-(--space-4) space-y-(--space-4)">
          <input type="hidden" name="decision" value="reject" />
          <Field label="เหตุผลที่ไม่อนุมัติ" name="note" error={rejectState.fieldErrors.note} hint="พนักงานจะเห็นเหตุผลนี้">
            {(props) => <textarea {...props} rows={3} maxLength={500} className={`${props.className} py-(--space-2)`} />}
          </Field>
          <FormMessage status={rejectState.status} message={rejectState.fieldErrors.note ? null : rejectState.message} />
          <div className="flex justify-end gap-(--space-2)">
            <button type="button" onClick={() => dialog.current?.close()} className={buttonSecondary}>
              ยกเลิก
            </button>
            <button type="submit" disabled={rejecting} className={buttonDanger}>
              ยืนยันไม่อนุมัติ
            </button>
          </div>
        </ActionForm>
      </dialog>
    </div>
  );
}
