"use client";

import { useId, useRef, useState } from "react";
import { control } from "./ui";

type Props = {
  id: string;
  name: string;
  accept?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};

/**
 * A file field in Thai. The browser's own "Choose File / No file chosen" follows the browser's language,
 * so the real `<input type="file">` is visually hidden (still focusable, still labelled by the Field label,
 * keyboard: Space/Enter opens the picker) and a button look-alike plus the file name are drawn beside it.
 */
export function FileInput({ id, name, accept, "aria-invalid": invalid, "aria-describedby": describedBy }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const statusId = useId();

  return (
    <div className="flex flex-wrap items-center gap-(--space-3)">
      <input
        ref={input}
        id={id}
        name={name}
        type="file"
        accept={accept}
        aria-invalid={invalid}
        aria-describedby={[describedBy, statusId].filter(Boolean).join(" ")}
        onChange={(event) => setFileName(event.target.files?.[0]?.name ?? "")}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        onClick={() => input.current?.click()}
        className={`${control} inline-flex w-auto cursor-pointer items-center justify-center bg-surface font-medium peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cobalt peer-aria-invalid:border-danger`}
      >
        เลือกไฟล์
      </span>
      <span id={statusId} aria-live="polite" className="min-w-0 break-all text-body-sm text-ink-muted">
        {fileName || "ยังไม่ได้เลือกไฟล์"}
      </span>
    </div>
  );
}
