/** Why a demo sign-in failed, and what the visitor is told. No next-auth import, so it is unit-testable. */

export class DemoAccountNotFoundError extends Error {
  constructor(email: string) {
    super(`Demo account ${email} does not exist. Run pnpm db:seed.`);
    this.name = "DemoAccountNotFoundError";
  }
}

export class DemoAccountInactiveError extends Error {
  constructor(email: string) {
    super(`Demo account ${email} exists but cannot sign in (employment ended?). Run pnpm db:reset-demo.`);
    this.name = "DemoAccountInactiveError";
  }
}

/** Auth.js wraps whatever authorize() throws as `error.cause.err`. */
function rootCause(error: unknown): unknown {
  return (error as { cause?: { err?: unknown } } | null)?.cause?.err ?? error;
}

/** Logs the real cause on the server and returns the message for the page. */
export function demoLoginErrorMessage(error: unknown): string {
  const cause = rootCause(error);
  console.error("[demo-login]", cause);
  return cause instanceof DemoAccountNotFoundError ? "ไม่พบบัญชีสาธิต" : "ระบบขัดข้อง กรุณาลองใหม่";
}
