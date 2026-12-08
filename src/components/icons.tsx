/** Line icons, drawn inline so no icon library is needed. Decorative: the text beside them carries meaning. */
const PATHS = {
  home: "M3 11 12 4l9 7M5 10v10h14V10",
  leave: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7",
  approve: "M4 4h16v16H4zM8 12l3 3 5-6",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
  payslip: "M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6",
  employees: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 7M18 14a7 7 0 0 1 4 7",
  payroll: "M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9v.01M18 15v.01",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4",
  audit: "M12 3a9 9 0 1 0 9 9M12 7v5l3 3M17 3l4 4",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "M6 6l12 12M18 6 6 18",
  chevron: "m6 9 6 6 6-6",
  check: "M5 12l5 5 9-10",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  draft: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  rejected: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9l6 6M15 9l-6 6",
  attachment: "M21 11 12 20a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8",
  plus: "M12 5v14M5 12h14",
  ended: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12h8",
  alert: "M12 4 2 20h20zM12 10v4M12 17v.01",
  lock: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4",
  print: "M7 9V3h10v6M7 17H4v-8h16v8h-3M7 14h10v7H7z",
  search: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM15 15l6 6",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
