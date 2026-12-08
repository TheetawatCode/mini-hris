"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ActionForm, DateField, Field, FormMessage } from "@/components/form";
import { buttonPrimary, buttonSecondary, card } from "@/components/ui";
import { createEmployeeAction, updateEmployeeAction } from "./actions";
import { initialFormState } from "@/components/form-state";

type Options = {
  departments: { id: string; name: string }[];
  managers: { id: string; label: string }[];
};

export type EmployeeDefaults = {
  code: string;
  firstNameTh: string;
  lastNameTh: string;
  email: string;
  departmentId: string;
  position: string;
  role: "EMPLOYEE" | "MANAGER" | "HR";
  managerId: string;
  startDate: string;
  ssoEnrolled: boolean;
};

const EMPTY: EmployeeDefaults = {
  code: "",
  firstNameTh: "",
  lastNameTh: "",
  email: "",
  departmentId: "",
  position: "",
  role: "EMPLOYEE",
  managerId: "",
  startDate: "",
  ssoEnrolled: true,
};

/** Without `employee` this creates one (and asks for the starting salary). */
export function EmployeeForm({
  employee,
  options,
  version,
  locked = {},
}: {
  employee?: { id: string } & EmployeeDefaults;
  options: Options;
  /** Changes after each save: the fields remount with the stored values, the success message stays. */
  version?: number;
  /** Fields that may not change, with the reason shown under each. The service enforces this too. */
  locked?: { email?: string; role?: string };
}) {
  const [state, action, pending] = useActionState(
    employee ? updateEmployeeAction.bind(null, employee.id) : createEmployeeAction,
    initialFormState,
  );
  const defaults = employee ?? EMPTY;
  const errors = state.fieldErrors;

  const text = (name: "code" | "firstNameTh" | "lastNameTh" | "email" | "position", label: string, type = "text") => (
    <Field label={label} name={name} error={errors[name]} hint={name === "email" ? locked.email : undefined}>
      {(props) => (
        <input
          {...props}
          type={type}
          autoComplete="off"
          required
          defaultValue={defaults[name]}
          readOnly={name === "email" && Boolean(locked.email)}
          className={`${props.className} read-only:bg-surface`}
        />
      )}
    </Field>
  );

  return (
    <ActionForm action={action} state={state} aria-label="ข้อมูลพนักงาน" className={`${card} space-y-(--space-4)`}>
      <div key={version} className="grid gap-(--space-4) md:grid-cols-2">
        {text("code", "รหัสพนักงาน")}
        {text("email", "อีเมล", "email")}
        {text("firstNameTh", "ชื่อ")}
        {text("lastNameTh", "นามสกุล")}
        <Field label="แผนก" name="departmentId" error={errors.departmentId}>
          {(props) => (
            <select {...props} required defaultValue={defaults.departmentId}>
              <option value="">เลือกแผนก</option>
              {options.departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        {text("position", "ตำแหน่ง")}
        <Field label="บทบาทในระบบ" name="role" error={errors.role} hint={locked.role}>
          {(props) => (
            <>
              <select {...props} defaultValue={defaults.role} disabled={Boolean(locked.role)}>
                <option value="EMPLOYEE">พนักงาน</option>
                <option value="MANAGER">หัวหน้า</option>
                <option value="HR">HR</option>
              </select>
              {/* A disabled control is not submitted. */}
              {locked.role && <input type="hidden" name="role" value={defaults.role} />}
            </>
          )}
        </Field>
        <Field label="หัวหน้า" name="managerId" error={errors.managerId}>
          {(props) => (
            <select {...props} defaultValue={defaults.managerId}>
              <option value="">ไม่มีหัวหน้า</option>
              {options.managers.map((manager) => (
                <option key={manager.id} value={manager.id}>
                  {manager.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <DateField label="วันเริ่มงาน" name="startDate" error={errors.startDate} defaultValue={defaults.startDate} />
        {!employee && (
          <Field label="เงินเดือนฐาน (บาทต่อเดือน)" name="baseSalary" error={errors.baseSalary} hint="มีผลตั้งแต่วันเริ่มงาน">
            {(props) => <input {...props} inputMode="decimal" autoComplete="off" required className={`${props.className} text-right font-mono`} />}
          </Field>
        )}
      </div>

      <label key={`sso-${version}`} className="flex min-h-(--hit-min) items-center gap-(--space-2)">
        <input type="checkbox" name="ssoEnrolled" defaultChecked={defaults.ssoEnrolled} className="size-5 accent-cobalt" />
        เข้าประกันสังคม (ม.33)
      </label>

      <FormMessage status={state.status} message={state.message} />

      <div className="flex flex-wrap justify-end gap-(--space-2)">
        <Link href="/hr/employees" className={buttonSecondary}>
          กลับ
        </Link>
        <button type="submit" disabled={pending} className={buttonPrimary}>
          {pending ? "กำลังบันทึก…" : "บันทึก"}
        </button>
      </div>
    </ActionForm>
  );
}
