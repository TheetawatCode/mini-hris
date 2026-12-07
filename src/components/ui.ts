/** Shared class strings, so every control keeps the same size, border and hit target. */
export const control =
  "block min-h-(--hit-min) w-full rounded-sm border border-hairline bg-canvas px-(--space-3) text-body text-ink aria-invalid:border-danger";

const button =
  "inline-flex min-h-(--hit-min) items-center justify-center gap-(--space-2) rounded-sm px-(--space-4) text-body font-medium disabled:opacity-60";

export const buttonPrimary = `${button} bg-cobalt text-on-navy`;
export const buttonSecondary = `${button} border border-hairline bg-canvas text-ink`;
export const buttonDanger = `${button} bg-danger text-on-navy`;

export const card = "rounded-md border border-hairline bg-canvas p-(--space-6) shadow-card";

export const link = "text-cobalt underline underline-offset-2";
