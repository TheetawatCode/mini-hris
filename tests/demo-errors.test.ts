import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoAccountInactiveError, DemoAccountNotFoundError, demoLoginErrorMessage } from "@/server/auth/demo-errors";

/** The shape Auth.js gives an error thrown inside authorize(). */
const wrapped = (err: Error) => Object.assign(new Error("CallbackRouteError"), { cause: { err, provider: "demo" } });

describe("demoLoginErrorMessage", () => {
  const log = vi.spyOn(console, "error");
  beforeEach(() => void log.mockImplementation(() => {}));
  afterEach(() => void log.mockReset());

  it("says the account is missing only when the user was not found", () => {
    const cause = new DemoAccountNotFoundError("a@example.com");
    expect(demoLoginErrorMessage(wrapped(cause))).toBe("ไม่พบบัญชีสาธิต");
    expect(log).toHaveBeenCalledWith("[demo-login]", cause);
  });

  it.each([
    ["a database failure", new Error("connect ECONNREFUSED")],
    ["an inactive account", new DemoAccountInactiveError("a@example.com")],
  ])("reports a system fault for %s and logs the real cause", (_label, cause) => {
    expect(demoLoginErrorMessage(wrapped(cause))).toBe("ระบบขัดข้อง กรุณาลองใหม่");
    expect(log).toHaveBeenCalledWith("[demo-login]", cause);
  });

  it("handles an error Auth.js did not wrap", () => {
    expect(demoLoginErrorMessage(new Error("boom"))).toBe("ระบบขัดข้อง กรุณาลองใหม่");
  });
});
