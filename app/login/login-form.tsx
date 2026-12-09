"use client";

import { useActionState, useEffect, useRef } from "react";
import { Icon } from "@/components/icons";
import { type LoginState, loginAsDemo, loginWithPassword } from "./actions";

const initial: LoginState = { error: null };

const DEMO_ROLES = [
  { role: "EMPLOYEE", label: "เข้าใช้เป็นพนักงาน" },
  { role: "MANAGER", label: "เข้าใช้เป็นหัวหน้า" },
  { role: "HR", label: "เข้าใช้เป็น HR" },
] as const;

const field =
  "mt-(--space-1) block min-h-(--hit-min) w-full rounded-sm border border-hairline bg-canvas px-(--space-3) text-body";
const primary =
  "min-h-(--hit-min) w-full rounded-sm bg-cobalt px-(--space-4) text-body font-medium text-on-navy disabled:opacity-60";
const secondary =
  "min-h-(--hit-min) w-full rounded-sm border border-hairline bg-canvas px-(--space-4) text-body font-medium text-ink disabled:opacity-60";

function ErrorText({ id, message }: { id: string; message: string | null }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="rounded-sm bg-danger-tint px-(--space-3) py-(--space-2) text-body-sm text-danger">
      {message}
    </p>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-(--space-1) flex items-center gap-(--space-1) text-body-sm text-danger">
      <Icon name="alert" className="size-4 shrink-0" />
      {message}
    </p>
  );
}

/**
 * With DEMO_MODE the visitor gets only the three demo buttons: no email or password to ask for.
 * Otherwise the form is `noValidate`, so empty and malformed fields get the Thai messages from
 * the server action (Zod) rather than the browser's.
 */
export function LoginForm({ demo }: { demo: boolean }) {
  const [passwordState, passwordAction, passwordPending] = useActionState(loginWithPassword, initial);
  const [demoState, demoAction, demoPending] = useActionState(loginAsDemo, initial);
  const pending = passwordPending || demoPending;
  const passwordForm = useRef<HTMLFormElement>(null);
  const emailError = passwordState.fieldErrors?.email;
  const passwordError = passwordState.fieldErrors?.password;

  useEffect(() => {
    passwordForm.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [passwordState]);

  return (
    <div className="mt-(--space-6) space-y-(--space-6)">
      {demo && (
        <form action={demoAction} className="space-y-(--space-2)" aria-label="เข้าใช้แบบสาธิต">
          <p className="text-body-sm text-ink-muted">ทดลองใช้ได้ทันที ไม่ต้องใช้รหัสผ่าน</p>
          {DEMO_ROLES.map(({ role, label }) => (
            <button key={role} type="submit" name="role" value={role} disabled={pending} className={secondary}>
              {label}
            </button>
          ))}
          <ErrorText id="demo-error" message={demoState.error} />
        </form>
      )}

      {!demo && (
        <form
          ref={passwordForm}
          action={passwordAction}
          noValidate
          className="space-y-(--space-4)"
          aria-label="เข้าสู่ระบบด้วยอีเมล"
        >
          <div>
            <label htmlFor="login-email" className="text-body-sm font-medium">
              อีเมล
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="username"
              defaultValue={passwordState.email}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? "email-error" : undefined}
              className={field}
            />
            <FieldError id="email-error" message={emailError} />
          </div>
          <div>
            <label htmlFor="login-password" className="text-body-sm font-medium">
              รหัสผ่าน
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              aria-invalid={passwordError ? true : undefined}
              aria-describedby={passwordError ? "password-field-error" : undefined}
              className={field}
            />
            <FieldError id="password-field-error" message={passwordError} />
          </div>
          <ErrorText id="password-error" message={passwordState.error} />
          <button type="submit" disabled={pending} className={primary}>
            {passwordPending ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
          </button>
        </form>
      )}
    </div>
  );
}
