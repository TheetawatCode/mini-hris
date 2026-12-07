"use client";

import { useActionState } from "react";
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

export function LoginForm({ demo }: { demo: boolean }) {
  const [passwordState, passwordAction, passwordPending] = useActionState(loginWithPassword, initial);
  const [demoState, demoAction, demoPending] = useActionState(loginAsDemo, initial);
  const pending = passwordPending || demoPending;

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

      <form action={passwordAction} className="space-y-(--space-4)" aria-label="เข้าสู่ระบบด้วยอีเมล">
        <label className="block text-body-sm font-medium">
          อีเมล
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            aria-describedby={passwordState.error ? "password-error" : undefined}
            className={field}
          />
        </label>
        <label className="block text-body-sm font-medium">
          รหัสผ่าน
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            aria-describedby={passwordState.error ? "password-error" : undefined}
            className={field}
          />
        </label>
        <ErrorText id="password-error" message={passwordState.error} />
        <button type="submit" disabled={pending} className={primary}>
          {passwordPending ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
        </button>
      </form>
    </div>
  );
}
