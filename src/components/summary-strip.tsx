import { Icon, type IconName } from "./icons";

/** Design System SummaryStrip: glass cards on a navy band. Glass is allowed only here and on login. */
export function SummaryStrip({ children }: { children: React.ReactNode }) {
  return (
    <section aria-label="สรุปวันนี้" className="rounded-lg bg-navy p-(--space-4) md:p-(--space-6)">
      <ul className="grid gap-(--space-3) sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">{children}</ul>
    </section>
  );
}

type CardProps = {
  testId: string;
  icon: IconName;
  label: string;
  value: React.ReactNode;
  children?: React.ReactNode;
};

export function SummaryCard({ testId, icon, label, value, children }: CardProps) {
  return (
    <li data-testid={testId} className="rounded-md bg-glass p-(--space-4) shadow-card backdrop-blur-md">
      <h2 className="flex items-center gap-(--space-2) text-body-sm font-medium text-ink-muted">
        <Icon name={icon} className="size-4" />
        {label}
      </h2>
      <p className="mt-(--space-1) text-heading">{value}</p>
      {children && <div className="text-body-sm text-ink-muted">{children}</div>}
    </li>
  );
}
