"use client";

import { useActionState, useRef } from "react";
import { FormMessage } from "@/components/form";
import { initialFormState } from "@/components/form-state";
import { Icon } from "@/components/icons";
import { buttonPrimary, buttonSecondary } from "@/components/ui";
import { createRunAction, runTransitionAction } from "./actions";

export function CreateRunButton({ label }: { label: string }) {
  const [state, action, pending] = useActionState(createRunAction, initialFormState);
  return (
    <div className="space-y-(--space-2)">
      <form action={action}>
        <button type="submit" disabled={pending} className={buttonPrimary}>
          <Icon name="plus" className="size-4" />
          {label}
        </button>
      </form>
      <FormMessage status={state.status} message={state.message} />
    </div>
  );
}

type Step = "calculate" | "approve" | "lock";

const CONFIRM: Record<Exclude<Step, "calculate">, { title: string; body: string; button: string }> = {
  approve: {
    title: "อนุมัติรอบเงินเดือน",
    body: "ตรวจตารางสรุปและคำเตือนแล้ว หลังอนุมัติ ใบลาและเงินเดือนในเดือนนี้จะแก้ไขไม่ได้",
    button: "ยืนยันอนุมัติ",
  },
  lock: {
    title: "ปิดรอบเงินเดือน",
    body: "หลังปิดรอบ ข้อมูลรอบนี้และสลิปทั้งหมดจะแก้ไขไม่ได้อีก และพนักงานจะเห็นสลิปของตัวเอง",
    button: "ยืนยันปิดรอบ",
  },
};

/** One transition button. Approve and lock ask first, since neither can be undone. */
export function RunStepButton({ runId, step, label, primary }: { runId: string; step: Step; label: string; primary?: boolean }) {
  const [state, action, pending] = useActionState(runTransitionAction.bind(null, runId, step), initialFormState);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = `confirm-${step}`;
  const className = primary ? buttonPrimary : buttonSecondary;

  if (step === "calculate") {
    return (
      <div className="space-y-(--space-2)">
        <form action={action}>
          <button type="submit" disabled={pending} className={className}>
            {pending ? "กำลังคำนวณ…" : label}
          </button>
        </form>
        <FormMessage status={state.status} message={state.message} />
      </div>
    );
  }

  const confirm = CONFIRM[step];
  return (
    <div className="space-y-(--space-2)">
      <button type="button" onClick={() => dialog.current?.showModal()} className={className}>
        {label}
      </button>
      <FormMessage status={state.status} message={state.message} />
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-lg bg-canvas p-(--space-6) text-ink shadow-overlay backdrop:bg-navy/50"
      >
        <h2 id={titleId} className="text-title">
          {confirm.title}
        </h2>
        <p className="mt-(--space-2) text-body-sm text-ink-muted">{confirm.body}</p>
        <form action={action} onSubmit={() => dialog.current?.close()} className="mt-(--space-4) flex justify-end gap-(--space-2)">
          <button type="button" onClick={() => dialog.current?.close()} className={buttonSecondary}>
            ยกเลิก
          </button>
          <button type="submit" disabled={pending} className={buttonPrimary}>
            {confirm.button}
          </button>
        </form>
      </dialog>
    </div>
  );
}
