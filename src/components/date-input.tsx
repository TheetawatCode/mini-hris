"use client";

import { useId, useState } from "react";
import { dateFromParts, daysInMonth, type DateParts, partsFromIso, toBuddhistYear } from "./date-parts";
import { control } from "./ui";

const monthName = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "UTC", month: "long" });
const MONTHS = Array.from({ length: 12 }, (_, index) => monthName.format(new Date(Date.UTC(2000, index, 1))));

type PickerProps = {
  id: string;
  name: string;
  /** ISO day ("2026-12-15") or "". */
  value: string;
  onChange: (iso: string) => void;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};

/**
 * Day, month and Buddhist Era year as three controls: the browser's own date input shows Gregorian years
 * (SPEC §6 wants พ.ศ.). The value stays ISO: a hidden input carries it to the server, and `onChange`
 * gets "" until the three parts make a real day. The Field label points at the day select (`id`).
 */
export function DatePicker({ id, name, value, onChange, "aria-invalid": invalid, "aria-describedby": describedBy }: PickerProps) {
  const [parts, setParts] = useState<DateParts>(() => partsFromIso(value));
  const [seen, setSeen] = useState(value);
  const yearHintId = useId();

  // The parent moved the value (e.g. the end date follows a later start): follow it, but never
  // overwrite parts the user is still filling in.
  if (value !== seen) {
    setSeen(value);
    if (value !== dateFromParts(parts)) setParts(partsFromIso(value));
  }

  const update = (next: DateParts) => {
    const max = daysInMonth(next);
    const day = next.day && Number(next.day) > max ? String(max) : next.day;
    const merged = { ...next, day };
    setParts(merged);
    const iso = dateFromParts(merged);
    setSeen(iso);
    if (iso !== value) onChange(iso);
  };

  const yearTyped = parts.year.length === 4;
  const yearBad = yearTyped && dateFromParts({ day: "1", month: "1", year: parts.year }) === "";
  const days = Array.from({ length: daysInMonth(parts) }, (_, index) => String(index + 1));

  return (
    <div role="group">
      <div className="grid grid-cols-[4.75rem_minmax(0,1fr)_6rem] gap-(--space-2)">
        <select
          id={id}
          className={control}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          value={parts.day}
          onChange={(event) => update({ ...parts, day: event.target.value })}
        >
          <option value="">วัน</option>
          {days.map((day) => (
            <option key={day} value={day}>
              {day}
            </option>
          ))}
        </select>
        <select
          aria-label="เดือน"
          className={control}
          aria-invalid={invalid}
          value={parts.month}
          onChange={(event) => update({ ...parts, month: event.target.value })}
        >
          <option value="">เดือน</option>
          {MONTHS.map((month, index) => (
            <option key={month} value={String(index + 1)}>
              {month}
            </option>
          ))}
        </select>
        <input
          aria-label="ปี พ.ศ."
          className={`${control} font-mono`}
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          placeholder="พ.ศ."
          aria-invalid={invalid || yearBad || undefined}
          aria-describedby={yearBad ? yearHintId : undefined}
          value={parts.year}
          onChange={(event) => update({ ...parts, year: event.target.value.replace(/\D/g, "") })}
        />
      </div>
      {yearBad && (
        <p id={yearHintId} className="text-caption text-danger">
          กรอกปีเป็น พ.ศ. เช่น {toBuddhistYear(2026)}
        </p>
      )}
      <input type="hidden" name={name} value={dateFromParts(parts)} />
    </div>
  );
}

/** A DatePicker that keeps its own value, for forms that only read the submitted field. */
export function DateInput({ defaultValue = "", ...props }: Omit<PickerProps, "value" | "onChange"> & { defaultValue?: string }) {
  const [value, setValue] = useState(defaultValue);
  return <DatePicker {...props} value={value} onChange={setValue} />;
}
