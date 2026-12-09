"use server";

// Public by design: these actions create the session, so there is no user to guard yet.
// Allow-listed in tests/server-actions-guarded.test.ts.

import { unstable_rethrow } from "next/navigation";
import { signIn, signOut } from "@/server/auth/auth";
import { isDemoMode } from "@/server/auth/demo";
import { demoLoginErrorMessage } from "@/server/auth/demo-errors";
import { passwordLoginErrorMessage } from "@/server/auth/login-errors";
import { type PasswordLoginFieldErrors, passwordLoginFieldErrors } from "@/server/auth/password-schema";

export type LoginState = {
  error: string | null;
  fieldErrors?: PasswordLoginFieldErrors;
  /** The email that was typed: React empties the form after an action, and a retry should not retype it. */
  email?: string;
};

export async function loginWithPassword(_prev: LoginState, form: FormData): Promise<LoginState> {
  const input = { email: form.get("email"), password: form.get("password") };
  // The form has no browser validation, so an empty or malformed field is answered here, in Thai.
  const fieldErrors = passwordLoginFieldErrors(input);
  const email = typeof input.email === "string" ? input.email : "";
  if (fieldErrors) return { error: null, fieldErrors, email };
  try {
    await signIn("password", { ...input, redirectTo: "/" });
  } catch (error) {
    unstable_rethrow(error); // the redirect after a successful sign-in
    return { error: passwordLoginErrorMessage(error), email };
  }
  return { error: null };
}

export async function loginAsDemo(_prev: LoginState, form: FormData): Promise<LoginState> {
  if (!isDemoMode()) return { error: "การเข้าใช้แบบสาธิตปิดอยู่" };
  try {
    await signIn("demo", { role: form.get("role"), redirectTo: "/" });
  } catch (error) {
    unstable_rethrow(error); // the redirect after a successful sign-in
    return { error: demoLoginErrorMessage(error) };
  }
  return { error: null };
}

export async function logout(): Promise<void> {
  await signOut({ redirectTo: "/login" });
}
