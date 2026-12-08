import { Icon } from "./icons";

const STATUS = {
  ACTIVE: { label: "ทำงานอยู่", icon: "check", tone: "bg-success-tint text-success" },
  ENDED: { label: "พ้นสภาพแล้ว", icon: "ended", tone: "bg-surface text-ink-muted" },
} as const;

/** For accounts with no password yet. */
export function InactiveAccountBadge() {
  return (
    <span className="inline-flex items-center gap-(--space-1) whitespace-nowrap rounded-pill bg-warning-tint px-(--space-2) text-caption text-warning">
      <Icon name="alert" className="size-3.5" />
      ยังไม่เปิดใช้บัญชี
    </span>
  );
}

/** Status is always icon + word; colour is never the only signal. */
export function EmployeeStatusBadge({ status }: { status: keyof typeof STATUS }) {
  const { label, icon, tone } = STATUS[status];
  return (
    <span
      className={`inline-flex items-center gap-(--space-1) whitespace-nowrap rounded-pill px-(--space-2) text-caption ${tone}`}
    >
      <Icon name={icon} className="size-3.5" />
      {label}
    </span>
  );
}

export type LeaveStatus = "DRAFT" | "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

/** Design System leave statuses: always icon + word. */
const LEAVE_STATUS = {
  DRAFT: { label: "ฉบับร่าง", icon: "draft", tone: "bg-surface text-ink-muted" },
  PENDING: { label: "รออนุมัติ", icon: "clock", tone: "bg-warning-tint text-warning" },
  APPROVED: { label: "อนุมัติแล้ว", icon: "check", tone: "bg-success-tint text-success" },
  REJECTED: { label: "ไม่อนุมัติ", icon: "rejected", tone: "bg-danger-tint text-danger" },
  CANCELLED: { label: "ยกเลิกแล้ว", icon: "ended", tone: "bg-surface text-ink-muted" },
} as const;

export function LeaveStatusBadge({ status }: { status: LeaveStatus }) {
  const { label, icon, tone } = LEAVE_STATUS[status];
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

export type PayrollStatus = "DRAFT" | "CALCULATED" | "APPROVED" | "LOCKED";

/** Payroll run statuses (SPEC §3.3), in the Design System words where they exist. Icon + word. */
const PAYROLL_STATUS = {
  DRAFT: { label: "ฉบับร่าง", icon: "draft", tone: "bg-surface text-ink-muted" },
  CALCULATED: { label: "รออนุมัติ", icon: "clock", tone: "bg-warning-tint text-warning" },
  APPROVED: { label: "อนุมัติแล้ว", icon: "check", tone: "bg-success-tint text-success" },
  LOCKED: { label: "ปิดรอบแล้ว", icon: "lock", tone: "bg-cobalt-tint text-cobalt" },
} as const;

export function PayrollStatusBadge({ status }: { status: PayrollStatus }) {
  const { label, icon, tone } = PAYROLL_STATUS[status];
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
