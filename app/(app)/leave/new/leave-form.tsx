"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { DatePicker } from "@/components/date-input";
import { FileInput } from "@/components/file-input";
import { ActionForm, Field, FormMessage } from "@/components/form";
import { initialFormState } from "@/components/form-state";
import { LeaveDays } from "@/components/figure";
import { formatIsoDateLong, formatLeaveDays } from "@/components/format";
import { Icon } from "@/components/icons";
import { buttonPrimary, buttonSecondary, card } from "@/components/ui";
import type { LeavePreview } from "@/server/services/leave";
import { previewLeaveAction, saveLeaveAction } from "../actions";

type LeaveTypeOption = {
  id: string;
  nameTh: string;
  paid: boolean;
  /** "4.0", or null for unpaid leave. */
  remaining: string | null;
  /** ISO day; set while the employee is not yet eligible. */
  eligibleFrom: string | null;
  requiresAttachmentAfterDays: number | null;
};

type Draft = {
  id: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  startHalf: string;
  endHalf: string;
  reason: string;
  attachmentName: string | null;
};

const PREVIEW_DELAY_MS = 250;

function typeLabel(type: LeaveTypeOption): string {
  if (type.eligibleFrom) return `${type.nameTh} (มีสิทธิ์ตั้งแต่ ${formatIsoDateLong(type.eligibleFrom)})`;
  if (type.remaining === null) return `${type.nameTh} (ไม่จำกัดวัน)`;
  return `${type.nameTh} (คงเหลือ ${formatLeaveDays(type.remaining)})`;
}

/** The figures beside the form, updated as the user types. The server re-checks everything on submit. */
function Summary({ preview, loading, type }: { preview: LeavePreview | null; loading: boolean; type?: LeaveTypeOption }) {
  return (
    <aside aria-labelledby="summary-title" className={`${card} space-y-(--space-3) lg:sticky lg:top-[calc(var(--topbar-height)+var(--space-6))]`}>
      <h2 id="summary-title" className="text-title">
        สรุปใบลา
      </h2>
      <div aria-live="polite" aria-busy={loading} className="space-y-(--space-3)">
        <p className="flex items-baseline justify-between gap-(--space-3)">
          <span className="text-body-sm text-ink-muted">จำนวนวันทำงาน</span>
          <span data-testid="preview-days" className="text-title">
            {preview?.workingDays ? <LeaveDays days={preview.workingDays} /> : "–"}
          </span>
        </p>
        {preview?.years.map((year) => (
          <p key={year.year} data-testid="preview-balance" className="flex items-baseline justify-between gap-(--space-3)">
            <span className="text-body-sm text-ink-muted">คงเหลือหลังยื่น (ปี {year.year + 543})</span>
            <span className={year.enough ? "" : "text-danger"}>
              <LeaveDays days={year.remaining} /> → <LeaveDays days={year.after} />
            </span>
          </p>
        ))}
        {type && !type.paid && <p className="text-body-sm text-ink-muted">{type.nameTh}ไม่จำกัดจำนวนวัน</p>}
        {preview?.attachmentRequired && (
          <p className="flex items-center gap-(--space-1) text-body-sm">
            <Icon name="attachment" className="size-4" />
            ต้องแนบไฟล์ประกอบ
          </p>
        )}
        {preview?.problem && (
          <p className="flex items-start gap-(--space-2) rounded-sm bg-warning-tint px-(--space-3) py-(--space-2) text-body-sm text-warning">
            <Icon name="alert" className="mt-1 size-4 shrink-0" />
            {preview.problem}
          </p>
        )}
      </div>
    </aside>
  );
}

export function LeaveForm({ types, draft }: { types: LeaveTypeOption[]; draft: Draft | null }) {
  const [state, action, pending] = useActionState(saveLeaveAction.bind(null, draft?.id ?? null), initialFormState);
  const errors = state.fieldErrors;

  const [leaveTypeId, setLeaveTypeId] = useState(draft?.leaveTypeId ?? "");
  const [startDate, setStartDate] = useState(draft?.startDate ?? "");
  const [endDate, setEndDate] = useState(draft?.endDate ?? "");
  const [startHalf, setStartHalf] = useState(draft?.startHalf ?? "");
  const [endHalf, setEndHalf] = useState(draft?.endHalf ?? "");
  const [preview, setPreview] = useState<LeavePreview | null>(null);
  const [loading, setLoading] = useState(false);

  const singleDay = !endDate || endDate === startDate;
  const type = types.find((option) => option.id === leaveTypeId);
  const draftId = draft?.id ?? null;

  useEffect(() => {
    if (!leaveTypeId || !startDate || !endDate) return;
    let stale = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      const result = await previewLeaveAction({ leaveTypeId, startDate, endDate, startHalf, endHalf }, draftId);
      if (!stale) {
        setPreview(result);
        setLoading(false);
      }
    }, PREVIEW_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [leaveTypeId, startDate, endDate, startHalf, endHalf, draftId]);

  /** Keeps the range and its half-day choices valid (see src/domain/leave/days.ts). */
  const setRange = (start: string, end: string) => {
    // A new start after the end moves the end with it.
    const nextEnd = !end || end < start ? start : end;
    setStartDate(start);
    setEndDate(nextEnd);
    if (nextEnd === start) setEndHalf("");
    else if (startHalf === "MORNING") setStartHalf("");
  };

  const ready = Boolean(leaveTypeId && startDate && endDate);

  return (
    <div className="grid gap-(--space-6) lg:grid-cols-[1fr_20rem] lg:items-start">
      <ActionForm action={action} state={state} aria-label="แบบฟอร์มใบลา" className={`${card} space-y-(--space-4)`}>
        {draft && (
          <p className="flex items-center gap-(--space-2) text-body-sm text-ink-muted">
            <Icon name="draft" className="size-4" />
            กำลังแก้ไขฉบับร่าง
          </p>
        )}
        <Field label="ประเภทการลา" name="leaveTypeId" error={errors.leaveTypeId}>
          {(props) => (
            <select {...props} required value={leaveTypeId} onChange={(event) => setLeaveTypeId(event.target.value)}>
              <option value="">เลือกประเภทการลา</option>
              {types.map((option) => (
                <option key={option.id} value={option.id}>
                  {typeLabel(option)}
                </option>
              ))}
            </select>
          )}
        </Field>

        <div className="grid gap-(--space-4) sm:grid-cols-2">
          <Field label="วันเริ่มลา" name="startDate" error={errors.startDate}>
            {({ id, name, "aria-invalid": invalid, "aria-describedby": describedBy }) => (
              <DatePicker id={id} name={name} aria-invalid={invalid} aria-describedby={describedBy} value={startDate} onChange={(value) => setRange(value, endDate)} />
            )}
          </Field>
          <Field label={singleDay ? "ช่วงเวลา" : "ช่วงเวลาวันแรก"} name="startHalf" error={errors.startHalf}>
            {(props) => (
              <select {...props} value={startHalf} onChange={(event) => setStartHalf(event.target.value)}>
                <option value="">เต็มวัน</option>
                {singleDay && <option value="MORNING">ครึ่งเช้า</option>}
                <option value="AFTERNOON">{singleDay ? "ครึ่งบ่าย" : "ครึ่งบ่าย (เริ่มลาช่วงบ่าย)"}</option>
              </select>
            )}
          </Field>
          <Field label="วันสิ้นสุด" name="endDate" error={errors.endDate}>
            {({ id, name, "aria-invalid": invalid, "aria-describedby": describedBy }) => (
              <DatePicker id={id} name={name} aria-invalid={invalid} aria-describedby={describedBy} value={endDate} onChange={(value) => setRange(startDate, value)} />
            )}
          </Field>
          {!singleDay && (
            <Field label="ช่วงเวลาวันสุดท้าย" name="endHalf" error={errors.endHalf}>
              {(props) => (
                <select {...props} value={endHalf} onChange={(event) => setEndHalf(event.target.value)}>
                  <option value="">เต็มวัน</option>
                  <option value="MORNING">ครึ่งเช้า (กลับมาทำงานช่วงบ่าย)</option>
                </select>
              )}
            </Field>
          )}
        </div>

        <Field label="เหตุผลการลา" name="reason" error={errors.reason}>
          {(props) => (
            <textarea {...props} required rows={3} maxLength={500} defaultValue={draft?.reason ?? ""} className={`${props.className} py-(--space-2)`} />
          )}
        </Field>

        {type?.requiresAttachmentAfterDays != null && (
          <Field
            label={preview?.attachmentRequired ? "ไฟล์แนบ (จำเป็น)" : "ไฟล์แนบ"}
            name="attachment"
            error={errors.attachment}
            hint={`${type.nameTh}ตั้งแต่ ${type.requiresAttachmentAfterDays} วันทำงานขึ้นไปต้องแนบไฟล์ · PDF, JPG หรือ PNG ไม่เกิน 5 MB${
              draft?.attachmentName ? ` · ไฟล์เดิม: ${draft.attachmentName} (เลือกไฟล์ใหม่เพื่อแทนที่)` : ""
            }`}
          >
            {({ id, name, "aria-invalid": invalid, "aria-describedby": describedBy }) => (
              <FileInput
                id={id}
                name={name}
                aria-invalid={invalid}
                aria-describedby={describedBy}
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              />
            )}
          </Field>
        )}

        <FormMessage status={state.status} message={state.message} />

        <div className="flex flex-wrap justify-end gap-(--space-2)">
          <Link href="/leave" className={buttonSecondary}>
            กลับ
          </Link>
          <button type="submit" name="intent" value="draft" disabled={pending} className={buttonSecondary}>
            บันทึกร่าง
          </button>
          <button type="submit" name="intent" value="submit" disabled={pending} className={buttonPrimary}>
            ยื่นใบลา
          </button>
        </div>
      </ActionForm>

      <Summary preview={ready ? preview : null} loading={loading} type={type} />
    </div>
  );
}
