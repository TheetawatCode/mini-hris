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
