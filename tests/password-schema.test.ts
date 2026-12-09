import { describe, expect, it } from "vitest";
import { passwordCredentials, passwordLoginFieldErrors } from "@/server/auth/password-schema";

describe("passwordLoginFieldErrors", () => {
  it("accepts a normal sign-in, and the email is trimmed and lower-cased", () => {
    expect(passwordLoginFieldErrors({ email: "  Pimchanok.W@Example.com ", password: "x" })).toBeNull();
    expect(passwordCredentials.parse({ email: "  Pimchanok.W@Example.com ", password: "x" }).email).toBe("pimchanok.w@example.com");
  });

  it("asks for both fields in Thai when the form is empty", () => {
    expect(passwordLoginFieldErrors({ email: "", password: "" })).toEqual({
      email: "กรุณากรอกอีเมล",
      password: "กรุณากรอกรหัสผ่าน",
    });
  });

  it("treats a missing field (FormData.get gives null) like an empty one", () => {
    expect(passwordLoginFieldErrors({ email: null, password: null })).toEqual({
      email: "กรุณากรอกอีเมล",
      password: "กรุณากรอกรหัสผ่าน",
    });
  });

  it("treats a blank email as missing, not as a bad format", () => {
    expect(passwordLoginFieldErrors({ email: "   ", password: "x" })).toEqual({ email: "กรุณากรอกอีเมล" });
  });

  it("names a malformed email", () => {
    expect(passwordLoginFieldErrors({ email: "not-an-email", password: "x" })).toEqual({ email: "รูปแบบอีเมลไม่ถูกต้อง" });
  });

  it("rejects a very long password", () => {
    expect(passwordLoginFieldErrors({ email: "a@example.com", password: "x".repeat(201) })).toEqual({
      password: "รหัสผ่านยาวเกินไป",
    });
  });
});
