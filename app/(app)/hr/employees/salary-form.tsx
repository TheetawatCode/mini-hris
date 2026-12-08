"use client";

import { useActionState } from "react";
import { ActionForm, DateField, Field, FormMessage } from "@/components/form";
import { buttonSecondary } from "@/components/ui";
import { addSalaryChangeAction } from "./actions";
import { type FormState, initialFormState } from "@/components/form-state";

function Fields({ state, pending }: { state: FormState; pending: boolean }) {
  return (
    <div className="grid gap-(--space-4) md:grid-cols-[1fr_1fr_auto] md:items-start">
      <DateField
        label="วันที่มีผล"
        name="effectiveDate"
        error={state.fieldErrors.effectiveDate}
        defaultValue={state.values.effectiveDate}
      />
      <Field label="เงินเดือนใหม่ (บาทต่อเดือน)" name="baseSalary" error={state.fieldErrors.baseSalary}>
        {(props) => (
          <input
            {...props}
            inputMode="decimal"
            autoComplete="off"
            required
            defaultValue={state.values.baseSalary}
            className={`${props.className} text-right font-mono`}
          />
        )}
      </Field>
      <button type="submit" disabled={pending} className={`${buttonSecondary} md:mt-[22px]`}>
        {pending ? "กำลังบันทึก…" : "เพิ่มรายการ"}
      </button>
    </div>
  );
}

export function SalaryForm({ employeeId, rows }: { employeeId: string; rows: number }) {
  const [state, action, pending] = useActionState(addSalaryChangeAction.bind(null, employeeId), initialFormState);

  return (
    <ActionForm action={action} state={state} aria-label="เพิ่มรายการเงินเดือน" className="space-y-(--space-3)">
      {/* A new row empties the fields. */}
      <Fields key={rows} state={state} pending={pending} />
      <FormMessage status={state.status} message={state.message} />
    </ActionForm>
  );
}
