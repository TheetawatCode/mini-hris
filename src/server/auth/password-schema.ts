import { z } from "zod";

/** Thai messages: the login form shows these instead of the browser's own ("Please fill out this field."). */
export const EMAIL_REQUIRED = "กรุณากรอกอีเมล";
export const EMAIL_INVALID = "รูปแบบอีเมลไม่ถูกต้อง";
export const PASSWORD_REQUIRED = "กรุณากรอกรหัสผ่าน";
export const PASSWORD_TOO_LONG = "รหัสผ่านยาวเกินไป";

export const passwordCredentials = z.object({
  email: z
    .string({ error: EMAIL_REQUIRED })
    .trim()
    .toLowerCase()
    .min(1, EMAIL_REQUIRED)
    .pipe(z.email(EMAIL_INVALID)),
  password: z.string({ error: PASSWORD_REQUIRED }).min(1, PASSWORD_REQUIRED).max(200, PASSWORD_TOO_LONG),
});

export type PasswordLoginFieldErrors = { email?: string; password?: string };

/** What was wrong with the sign-in form, per field, or null when it is fine to try the credentials. */
export function passwordLoginFieldErrors(input: unknown): PasswordLoginFieldErrors | null {
  const result = passwordCredentials.safeParse(input);
  if (result.success) return null;
  const errors: PasswordLoginFieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if ((field === "email" || field === "password") && !errors[field]) errors[field] = issue.message;
  }
  return errors;
}
