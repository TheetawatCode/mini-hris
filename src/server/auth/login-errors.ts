/** What the visitor is told when a sign-in fails. No next-auth import, so it is unit-testable. */

export const SYSTEM_FAULT = "ระบบขัดข้อง กรุณาลองใหม่";

/** Auth.js wraps whatever authorize() throws as `error.cause.err`. */
export function rootCause(error: unknown): unknown {
  return (error as { cause?: { err?: unknown } } | null)?.cause?.err ?? error;
}

/**
 * Auth.js raises CredentialsSignin only when authorize() returned null: the credentials were
 * refused. Anything else is our fault, so it is logged and not blamed on the visitor.
 */
export function passwordLoginErrorMessage(error: unknown): string {
  if ((error as { type?: unknown } | null)?.type === "CredentialsSignin") return "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
  console.error("[password-login]", rootCause(error));
  return SYSTEM_FAULT;
}
