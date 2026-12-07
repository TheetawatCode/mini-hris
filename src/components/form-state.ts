export type FormState = {
  status: "idle" | "saved" | "error";
  /** What was submitted, so a rejected form keeps its content. */
  values: Record<string, string>;
  fieldErrors: Record<string, string>;
  message: string | null;
};

export const initialFormState: FormState = { status: "idle", values: {}, fieldErrors: {}, message: null };
