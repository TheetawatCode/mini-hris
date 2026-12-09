export type FormState = {
  status: "idle" | "saved" | "error";
  /** What was submitted, so a rejected form keeps its content. */
  values: Record<string, string>;
  fieldErrors: Record<string, string>;
  message: string | null;
  /** Lines under the message, e.g. the leave requests that block a change. */
  details?: string[];
};

export const initialFormState: FormState = { status: "idle", values: {}, fieldErrors: {}, message: null };
