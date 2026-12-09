import { Icon, type IconName } from "./icons";

/**
 * Design System "Mini HRIS" v2.1 StatusBadge: one badge, one table of words. Always icon + word;
 * colour is never the only signal. Every status in the app goes through `StatusBadge`.
 */
type Look = { label: string; icon: IconName; tone: string };

const NEUTRAL = "bg-surface text-ink-muted";
const WARNING = "bg-warning-tint text-warning";
const SUCCESS = "bg-success-tint text-success";
const DANGER = "bg-danger-tint text-danger";
const COBALT = "bg-cobalt-tint text-cobalt";

export const LEAVE_STATUS = {
  DRAFT: { label: "ฉบับร่าง", icon: "draft", tone: NEUTRAL },
  PENDING: { label: "รออนุมัติ", icon: "clock", tone: WARNING },
  APPROVED: { label: "อนุมัติแล้ว", icon: "check", tone: SUCCESS },
  REJECTED: { label: "ไม่อนุมัติ", icon: "rejected", tone: DANGER },
  CANCELLED: { label: "ยกเลิกแล้ว", icon: "ended", tone: NEUTRAL },
} as const satisfies Record<string, Look>;

export const PAYROLL_STATUS = {
  DRAFT: { label: "ฉบับร่าง", icon: "draft", tone: NEUTRAL },
  CALCULATED: { label: "รออนุมัติ", icon: "clock", tone: WARNING },
  APPROVED: { label: "อนุมัติแล้ว", icon: "check", tone: SUCCESS },
  LOCKED: { label: "ปิดรอบแล้ว", icon: "lock", tone: COBALT },
} as const satisfies Record<string, Look>;

export const EMPLOYEE_STATUS = {
  ACTIVE: { label: "ทำงานอยู่", icon: "check", tone: SUCCESS },
  ENDED: { label: "พ้นสภาพแล้ว", icon: "ended", tone: NEUTRAL },
} as const satisfies Record<string, Look>;

/** Settings: a leave type that can be requested, or one switched off. */
export const SETTING_STATUS = {
  ACTIVE: { label: "ใช้งาน", icon: "check", tone: SUCCESS },
  INACTIVE: { label: "ปิดใช้งาน", icon: "ended", tone: NEUTRAL },
} as const satisfies Record<string, Look>;

/** For accounts with no password yet: not a status of the employee, an account state beside it. */
const ACCOUNT_INACTIVE = { label: "ยังไม่เปิดใช้บัญชี", icon: "alert", tone: WARNING } as const satisfies Look;

export function StatusBadge({ label, icon, tone, status }: Look & { status?: string }) {
  return (
    <span
      data-status={status}
      className={`inline-flex items-center gap-(--space-1) whitespace-nowrap rounded-pill px-(--space-2) text-caption ${tone}`}
    >
      <Icon name={icon} className="size-3.5" />
      {label}
    </span>
  );
}

export function InactiveAccountBadge() {
  return <StatusBadge {...ACCOUNT_INACTIVE} />;
}

export type EmployeeStatus = keyof typeof EMPLOYEE_STATUS;
export function EmployeeStatusBadge({ status }: { status: EmployeeStatus }) {
  return <StatusBadge {...EMPLOYEE_STATUS[status]} />;
}

export type LeaveStatus = keyof typeof LEAVE_STATUS;
export function LeaveStatusBadge({ status }: { status: LeaveStatus }) {
  return <StatusBadge {...LEAVE_STATUS[status]} status={status} />;
}

export type PayrollStatus = keyof typeof PAYROLL_STATUS;
export function PayrollStatusBadge({ status }: { status: PayrollStatus }) {
  return <StatusBadge {...PAYROLL_STATUS[status]} status={status} />;
}

export function SettingStatusBadge({ active }: { active: boolean }) {
  return <StatusBadge {...SETTING_STATUS[active ? "ACTIVE" : "INACTIVE"]} />;
}
