/** Input that breaks a rule. `fieldErrors` is keyed by form field name; messages are shown to the user. */
export class ValidationError extends Error {
  /**
   * `details`: lines that explain the refusal, e.g. the leave requests a holiday would change.
   * Shown under the form message.
   */
  constructor(
    readonly fieldErrors: Record<string, string>,
    readonly details: string[] = [],
  ) {
    super(Object.values(fieldErrors).join(" "));
    this.name = "ValidationError";
  }
}

export class NotFoundError extends Error {
  constructor(message = "ไม่พบข้อมูล") {
    super(message);
    this.name = "NotFoundError";
  }
}
