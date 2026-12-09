"use client";

import { startTransition, useEffect, useId, useRef } from "react";
import { DateInput } from "./date-input";
import { Icon } from "./icons";
import { control } from "./ui";

/**
 * A <form> for useActionState that keeps what was typed (React would otherwise reset it after the
 * action) and moves focus to the first invalid field.
 */
export function ActionForm({
  action,
  state,
  children,
  ...props
}: Omit<React.ComponentProps<"form">, "action" | "onSubmit"> & {
  action: (form: FormData) => void;
  state: object;
}) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [state]);

  return (
    <form
      {...props}
      ref={ref}
      noValidate
      action={action}
      onSubmit={(event) => {
        event.preventDefault();
        // Include the clicked button, so one form can have "save draft" and "submit".
        const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
        startTransition(() => action(data));
      }}
    >
      {children}
    </form>
  );
}

type FieldProps = {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  /** Renders the control; spread the props onto it. */
  children: (props: {
    id: string;
    name: string;
    className: string;
    "aria-invalid": boolean | undefined;
    "aria-describedby": string | undefined;
  }) => React.ReactNode;
};

/** Label, control, hint and the error message at the field. */
export function Field({ label, name, error, hint, children }: FieldProps) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div>
      <label htmlFor={id} className="text-body-sm font-medium">
        {label}
      </label>
      {children({
        id,
        name,
        className: control,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {hint && (
        <p id={`${id}-hint`} className="text-caption text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="flex items-center gap-(--space-1) text-body-sm text-danger">
          <Icon name="alert" className="size-4" />
          {error}
        </p>
      )}
    </div>
  );
}

/** A date field that reads and writes in the Buddhist Era (DatePicker); the submitted value is ISO. */
export function DateField({
  label,
  name,
  error,
  defaultValue = "",
}: Pick<FieldProps, "label" | "name" | "error"> & { defaultValue?: string }) {
  return (
    <Field label={label} name={name} error={error}>
      {({ id, name: fieldName, "aria-invalid": invalid, "aria-describedby": describedBy }) => (
        <DateInput id={id} name={fieldName} aria-invalid={invalid} aria-describedby={describedBy} defaultValue={defaultValue} />
      )}
    </Field>
  );
}

/** Result of the whole form. The live region stays mounted so screen readers announce changes. */
export function FormMessage({
  status,
  message,
  details = [],
}: {
  status: "idle" | "saved" | "error";
  message: string | null;
  details?: string[];
}) {
  const saved = status === "saved";
  return (
    <div aria-live="polite">
      {message && (
        <div
          className={`rounded-sm px-(--space-3) py-(--space-2) text-body-sm ${
            saved ? "bg-success-tint text-success" : "bg-danger-tint text-danger"
          }`}
        >
          <p className="flex items-center gap-(--space-2)">
            <Icon name={saved ? "check" : "alert"} className="size-4 shrink-0" />
            {message}
          </p>
          {details.length > 0 && (
            <ul className="mt-(--space-1) list-disc space-y-(--space-1) pl-(--space-8) text-ink">
              {details.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
