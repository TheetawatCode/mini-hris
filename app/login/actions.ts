"use server";

// Public by design: these actions create the session, so there is no user to guard yet.
// Allow-listed in tests/server-actions-guarded.test.ts.

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/server/auth/auth";
import { isDemoMode } from "@/server/auth/demo";

export type LoginState = { error: string | null };

function isCredentialsFailure(error: unknown): boolean {
  return error instanceof AuthError;
}

export async function loginWithPassword(_prev: LoginState, form: FormData): Promise<LoginState> {
  try {
    await signIn("password", {
      email: form.get("email"),
      password: form.get("password"),
      redirectTo: "/",
    });
  } catch (error) {
    if (isCredentialsFailure(error)) return { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" };
    throw error; // the redirect after a successful sign-in
  }
  return { error: null };
}

export async function loginAsDemo(_prev: LoginState, form: FormData): Promise<LoginState> {
  if (!isDemoMode()) return { error: "การเข้าใช้แบบสาธิตปิดอยู่" };
  try {
    await signIn("demo", { role: form.get("role"), redirectTo: "/" });
  } catch (error) {
    if (isCredentialsFailure(error)) return { error: "ไม่พบบัญชีสาธิต กรุณาลองใหม่ภายหลัง" };
    throw error;
  }
  return { error: null };
}

export async function logout(): Promise<void> {
  await signOut({ redirectTo: "/login" });
}
