"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import type { FormState } from "@/components/form-state";
import { ForbiddenError, requireRole } from "@/server/auth";
import { businessToday } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { NotFoundError, ValidationError } from "@/server/services/errors";
import { approveRun, calculateRun, createNextRun, lockPayrollRun } from "@/server/services/payroll";

function failed(error: unknown): FormState {
  unstable_rethrow(error);
  const state = { status: "error" as const, values: {}, fieldErrors: {}, message: null };
  if (error instanceof ValidationError) return { ...state, message: error.fieldErrors.form ?? error.message };
  if (error instanceof ForbiddenError || error instanceof NotFoundError) return { ...state, message: error.message };
  console.error(error);
  return { ...state, message: "บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง" };
}

function done(runId: string, what: string): never {
  revalidatePath("/hr/payroll");
  revalidatePath(`/hr/payroll/${runId}`);
  revalidatePath("/payslips");
  redirect(`/hr/payroll/${runId}?done=${what}`);
}

export async function createRunAction(): Promise<FormState> {
  const actor = await requireRole("HR");
  let runId: string;
  try {
    runId = (await createNextRun(getDb(), actor, businessToday())).id;
  } catch (error) {
    return failed(error);
  }
  done(runId, "created");
}

/** One action per transition; the service checks the status, four-eyes and the data. */
export async function runTransitionAction(runId: string, step: "calculate" | "approve" | "lock"): Promise<FormState> {
  const actor = await requireRole("HR");
  try {
    if (step === "calculate") await calculateRun(getDb(), actor, runId);
    else if (step === "approve") await approveRun(getDb(), actor, runId);
    else await lockPayrollRun(getDb(), actor, runId);
  } catch (error) {
    return failed(error);
  }
  done(runId, step);
}
