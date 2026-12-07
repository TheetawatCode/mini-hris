/** Input that breaks a rule. `fieldErrors` is keyed by form field name; messages are shown to the user. */
export class ValidationError extends Error {
  constructor(readonly fieldErrors: Record<string, string>) {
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
