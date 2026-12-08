import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { passwordLoginErrorMessage } from "@/server/auth/login-errors";

describe("passwordLoginErrorMessage", () => {
  const log = vi.spyOn(console, "error");
  beforeEach(() => void log.mockImplementation(() => {}));
  afterEach(() => void log.mockReset());

  it("blames the credentials only when they were refused", () => {
    const refused = Object.assign(new Error(), { type: "CredentialsSignin" });
    expect(passwordLoginErrorMessage(refused)).toBe("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
    expect(log).not.toHaveBeenCalled();
  });

  it("reports a system fault and logs the real cause when authorize() threw", () => {
    const cause = new Error("connect ECONNREFUSED");
    const wrapped = Object.assign(new Error(), { type: "CallbackRouteError", cause: { err: cause } });
    expect(passwordLoginErrorMessage(wrapped)).toBe("ระบบขัดข้อง กรุณาลองใหม่");
    expect(log).toHaveBeenCalledWith("[password-login]", cause);
  });

  it("reports a system fault for an error Auth.js did not raise", () => {
    const error = new Error("boom");
    expect(passwordLoginErrorMessage(error)).toBe("ระบบขัดข้อง กรุณาลองใหม่");
    expect(log).toHaveBeenCalledWith("[password-login]", error);
  });
});
