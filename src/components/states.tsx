import { Icon, type IconName } from "./icons";
import { card } from "./ui";

export function LoadingState({ label = "กำลังโหลดข้อมูล" }: { label?: string }) {
  return (
    <div role="status" className={`${card} space-y-(--space-3)`}>
      <p className="text-body-sm text-ink-muted">{label}…</p>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} aria-hidden="true" className="h-(--table-row) animate-pulse rounded-sm bg-surface" />
      ))}
    </div>
  );
}

type MessageProps = {
  icon: IconName;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
};

/** Empty, error, not-found and forbidden all share this layout. */
export function MessageState({ icon, title, children, action }: MessageProps) {
  return (
    <div className={`${card} flex flex-col items-center gap-(--space-2) text-center`}>
      <Icon name={icon} className="size-8 text-ink-muted" />
      <h2 className="text-title">{title}</h2>
      {children && <p className="text-ink-muted">{children}</p>}
      {action && <div className="mt-(--space-2)">{action}</div>}
    </div>
  );
}
