"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import { ActionForm, DateField, Field, FormMessage } from "@/components/form";
import { type FormState, initialFormState } from "@/components/form-state";
import { Icon } from "@/components/icons";
import { buttonDanger, buttonPrimary, buttonSecondary } from "@/components/ui";
import {
  createHolidayAction,
  deleteHolidayAction,
  deleteLeaveTypeAction,
  setLeaveTypeActiveAction,
  updateHolidayAction,
  updateLeaveTypeAction,
} from "./actions";

const dialogClass =
  "m-auto w-[min(32rem,calc(100%-2rem))] rounded-lg bg-canvas p-(--space-6) text-ink shadow-overlay backdrop:bg-navy/50";
const smallButton = "min-h-(--hit-min) px-(--space-3) text-body-sm";
// The same width in every row, whatever the label ("เปิดใช้งาน" / "ปิดใช้งาน"), so the buttons line up.
const editWidth = "min-w-[4.5rem]";
const toggleWidth = "min-w-[7rem]";
const deleteWidth = "min-w-[4rem]";

/** A modal that closes itself once its action has saved. */
function useDialog(state: FormState) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (state.status === "saved") ref.current?.close();
  }, [state]);
  return ref;
}

function DialogShell({
  dialog,
  title,
  children,
}: {
  dialog: React.RefObject<HTMLDialogElement | null>;
  title: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <dialog ref={dialog} aria-labelledby={id} className={dialogClass}>
      <h2 id={id} className="text-title">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

function CancelButton({ dialog }: { dialog: React.RefObject<HTMLDialogElement | null> }) {
  return (
    <button type="button" onClick={() => dialog.current?.close()} className={buttonSecondary}>
      ยกเลิก
    </button>
  );
}

/** Asks before a delete; the refusal, if any, is shown inside the dialog. */
function ConfirmDelete({
  label,
  title,
  body,
  action: serverAction,
}: {
  label: string;
  title: string;
  body: string;
  action: () => Promise<FormState>;
}) {
  const [state, action, pending] = useActionState(serverAction, initialFormState);
  const dialog = useDialog(state);
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={`${buttonSecondary} ${smallButton} ${deleteWidth} text-danger`}>
        ลบ<span className="sr-only"> {label}</span>
      </button>
      <DialogShell dialog={dialog} title={title}>
        <p className="mt-(--space-2) text-body-sm text-ink-muted">{body}</p>
        <form action={action} className="mt-(--space-4) space-y-(--space-4)">
          <FormMessage status={state.status === "saved" ? "idle" : state.status} message={state.status === "error" ? state.message : null} details={state.details} />
          <div className="flex justify-end gap-(--space-2)">
            <CancelButton dialog={dialog} />
            <button type="submit" disabled={pending} className={buttonDanger}>
              ยืนยันลบ
            </button>
          </div>
        </form>
      </DialogShell>
    </>
  );
}

// ------------------------------------------------------------------------------------ leave types

export type LeaveTypeView = {
  id: string;
  nameTh: string;
  daysPerYear: number;
  paid: boolean;
  minServiceMonths: number;
  requiresAttachmentAfterDays: number | null;
  active: boolean;
  requestCount: number;
};

function NumberField({ label, name, error, defaultValue, hint }: { label: string; name: string; error?: string; defaultValue: string; hint?: string }) {
  return (
    <Field label={label} name={name} error={error} hint={hint}>
      {(props) => (
        <input
          {...props}
          inputMode="numeric"
          autoComplete="off"
          defaultValue={defaultValue}
          className={`${props.className} text-right font-mono`}
        />
      )}
    </Field>
  );
}

function EditLeaveType({ type }: { type: LeaveTypeView }) {
  const [state, action, pending] = useActionState(updateLeaveTypeAction.bind(null, type.id), initialFormState);
  const dialog = useDialog(state);
  // After a refusal, show what was typed; otherwise the saved values.
  const value = (key: keyof LeaveTypeView, fallback: string) => (state.status === "error" ? (state.values[key] ?? "") : fallback);
  const paid = state.status === "error" ? state.values.paid === "on" : type.paid;

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={`${buttonSecondary} ${smallButton} ${editWidth}`}>
        แก้ไข<span className="sr-only"> {type.nameTh}</span>
      </button>
      <DialogShell dialog={dialog} title={`แก้ไขประเภทการลา: ${type.nameTh}`}>
        <ActionForm key={state.status === "saved" ? JSON.stringify(type) : "editing"} action={action} state={state} className="mt-(--space-4) space-y-(--space-4)">
          <Field label="ชื่อประเภทการลา" name="nameTh" error={state.fieldErrors.nameTh}>
            {(props) => <input {...props} autoComplete="off" defaultValue={value("nameTh", type.nameTh)} />}
          </Field>
          <div className="grid gap-(--space-4) sm:grid-cols-2">
            <NumberField label="สิทธิ์ต่อปี (วัน)" name="daysPerYear" error={state.fieldErrors.daysPerYear} defaultValue={value("daysPerYear", String(type.daysPerYear))} />
            <NumberField
              label="อายุงานขั้นต่ำ (เดือน)"
              name="minServiceMonths"
              error={state.fieldErrors.minServiceMonths}
              defaultValue={value("minServiceMonths", String(type.minServiceMonths))}
            />
          </div>
          <NumberField
            label="ต้องแนบไฟล์เมื่อลาตั้งแต่ (วันทำงาน)"
            name="requiresAttachmentAfterDays"
            error={state.fieldErrors.requiresAttachmentAfterDays}
            defaultValue={value("requiresAttachmentAfterDays", type.requiresAttachmentAfterDays?.toString() ?? "")}
            hint="เว้นว่างถ้าไม่ต้องแนบไฟล์"
          />
          <div>
            <label className="flex min-h-(--hit-min) items-center gap-(--space-2)">
              <input
                type="checkbox"
                name="paid"
                defaultChecked={paid}
                aria-invalid={state.fieldErrors.paid ? true : undefined}
                className="size-5"
              />
              รับค่าจ้าง
            </label>
            <p className="text-caption text-ink-muted">ไม่ติ๊ก: วันลาประเภทนี้หักเงินเดือนและไม่จำกัดจำนวนวัน</p>
          </div>
          <FormMessage status={state.status === "saved" ? "idle" : state.status} message={state.status === "error" ? state.message : null} details={state.details} />
          <div className="flex justify-end gap-(--space-2)">
            <CancelButton dialog={dialog} />
            <button type="submit" disabled={pending} className={buttonPrimary}>
              {pending ? "กำลังบันทึก…" : "บันทึก"}
            </button>
          </div>
        </ActionForm>
      </DialogShell>
    </>
  );
}

function ToggleActive({ type }: { type: LeaveTypeView }) {
  const [state, action, pending] = useActionState(setLeaveTypeActiveAction.bind(null, type.id, !type.active), initialFormState);
  return (
    <form action={action} className="contents">
      <button type="submit" disabled={pending} className={`${buttonSecondary} ${smallButton} ${toggleWidth}`}>
        {type.active ? "ปิดใช้งาน" : "เปิดใช้งาน"}
        <span className="sr-only"> {type.nameTh}</span>
      </button>
      {state.status === "error" && <FormMessage status="error" message={state.message} />}
    </form>
  );
}

export function LeaveTypeActions({ type }: { type: LeaveTypeView }) {
  return (
    <div className="flex flex-wrap justify-start gap-(--space-2)">
      <EditLeaveType type={type} />
      <ToggleActive type={type} />
      {type.requestCount === 0 && (
        <ConfirmDelete
          label={type.nameTh}
          title={`ลบประเภทการลา: ${type.nameTh}`}
          body="ยังไม่มีใบลาประเภทนี้ ลบแล้วกู้คืนไม่ได้"
          action={deleteLeaveTypeAction.bind(null, type.id)}
        />
      )}
    </div>
  );
}

// --------------------------------------------------------------------------------------- holidays

/** `total`: holidays in all years; it changes on every add, which empties the fields. */
export function AddHoliday({ total }: { total: number }) {
  const [state, action, pending] = useActionState(createHolidayAction, initialFormState);
  return (
    <ActionForm action={action} state={state} aria-label="เพิ่มวันหยุด" className="space-y-(--space-3)">
      {/* A saved holiday empties the fields. */}
      <div
        key={total}
        className="grid gap-(--space-4) md:grid-cols-[1fr_2fr_auto] md:items-start"
      >
        <DateField label="วันที่" name="date" error={state.fieldErrors.date} defaultValue={state.values.date} />
        <Field label="ชื่อวันหยุด" name="nameTh" error={state.fieldErrors.nameTh}>
          {(props) => <input {...props} autoComplete="off" defaultValue={state.values.nameTh} />}
        </Field>
        <button type="submit" disabled={pending} className={`${buttonPrimary} md:mt-[22px]`}>
          <Icon name="plus" className="size-4" />
          {pending ? "กำลังเพิ่ม…" : "เพิ่มวันหยุด"}
        </button>
      </div>
      <FormMessage status={state.status} message={state.message} details={state.details} />
    </ActionForm>
  );
}

function EditHoliday({ holiday }: { holiday: { id: string; date: string; nameTh: string; label: string } }) {
  const [state, action, pending] = useActionState(updateHolidayAction.bind(null, holiday.id), initialFormState);
  const dialog = useDialog(state);
  const values = state.status === "error" ? state.values : { date: holiday.date, nameTh: holiday.nameTh };
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={`${buttonSecondary} ${smallButton} ${editWidth}`}>
        แก้ไข<span className="sr-only"> {holiday.label}</span>
      </button>
      <DialogShell dialog={dialog} title={`แก้ไขวันหยุด: ${holiday.nameTh}`}>
        <ActionForm key={state.status === "saved" ? `${holiday.date}${holiday.nameTh}` : "editing"} action={action} state={state} className="mt-(--space-4) space-y-(--space-4)">
          <DateField label="วันที่" name="date" error={state.fieldErrors.date} defaultValue={values.date} />
          <Field label="ชื่อวันหยุด" name="nameTh" error={state.fieldErrors.nameTh}>
            {(props) => <input {...props} autoComplete="off" defaultValue={values.nameTh} />}
          </Field>
          <FormMessage status={state.status === "saved" ? "idle" : state.status} message={state.status === "error" ? state.message : null} details={state.details} />
          <div className="flex justify-end gap-(--space-2)">
            <CancelButton dialog={dialog} />
            <button type="submit" disabled={pending} className={buttonPrimary}>
              {pending ? "กำลังบันทึก…" : "บันทึก"}
            </button>
          </div>
        </ActionForm>
      </DialogShell>
    </>
  );
}

export function HolidayActions({ holiday }: { holiday: { id: string; date: string; nameTh: string; label: string } }) {
  return (
    <div className="flex flex-wrap justify-start gap-(--space-2)">
      <EditHoliday holiday={holiday} />
      <ConfirmDelete
        label={holiday.label}
        title={`ลบวันหยุด: ${holiday.nameTh}`}
        body={`${holiday.label} จะกลับเป็นวันทำงาน`}
        action={deleteHolidayAction.bind(null, holiday.id)}
      />
    </div>
  );
}
