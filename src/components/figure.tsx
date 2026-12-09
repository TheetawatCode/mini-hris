import { formatDaysNumber } from "./format";

/**
 * A figure with its unit ("8.5 วัน", "6 เดือน"): the number in IBM Plex Mono, the unit in the sans font.
 * Set as one mono string, the space is a mono-width space and reads as a double space before the unit.
 */
export function Figure({ value, unit }: { value: string | number; unit: string }) {
  return (
    <>
      <span className="font-mono">{value}</span>
      <span className="font-sans"> {unit}</span>
    </>
  );
}

/** Leave days: "2.0" → "2 วัน". For plain text (select options, audit lines) use formatLeaveDays. */
export function LeaveDays({ days }: { days: string | number }) {
  return <Figure value={formatDaysNumber(String(days))} unit="วัน" />;
}
