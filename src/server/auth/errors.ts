/** No signed-in user, or the session points at a user who can no longer sign in. */
export class UnauthenticatedError extends Error {
  constructor(message = "กรุณาเข้าสู่ระบบ") {
    super(message);
    this.name = "UnauthenticatedError";
  }
}

/** Signed in, but not allowed to do this. */
export class ForbiddenError extends Error {
  constructor(message = "คุณไม่มีสิทธิ์ทำรายการนี้") {
    super(message);
    this.name = "ForbiddenError";
  }
}
