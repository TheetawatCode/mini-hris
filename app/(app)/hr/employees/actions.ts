"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { ForbiddenError, requireRole } from "@/server/auth";
import { getDb } from "@/server/db/client";
import { addSalaryChange, createEmployee, endEmployment, updateEmployee } from "@/server/services/employees";
import { NotFoundError, ValidationError } from "@/server/services/errors";
import { bangkokToday } from "@/server/time";
import type { FormState } from "./form-state";

const values = (form: FormData) =>
  Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string"));

/** Turns a service failure into form state. Next.js control flow (redirects) passes through. */
function failed(error: unknown, input: Record<string, string>): FormState {
  unstable_rethrow(error);
  const state = { status: "error" as const, values: input, fieldErrors: {}, message: null };
  if (error instanceof ValidationError) {
    return { ...state, fieldErrors: error.fieldErrors, message: error.fieldErrors.form ?? null };
  }
  if (error instanceof ForbiddenError || error instanceof NotFoundError) return { ...state, message: error.message };
  console.error(error);
  return { ...state, message: "บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง" };
}

function saved(id: string, message: string): FormState {
  revalidatePath(`/hr/employees/${id}`);
  revalidatePath("/hr/employees");
  return { status: "saved", values: {}, fieldErrors: {}, message };
}

export async function createEmployeeAction(_prev: FormState, form: FormData): Promise<FormState> {
  const actor = await requireRole("HR");
  const input = values(form);
  let id: string;
  try {
    ({ id } = await createEmployee(getDb(), actor, input, bangkokToday(new Date())));
  } catch (error) {
    return failed(error, input);
  }
  revalidatePath("/hr/employees");
  redirect(`/hr/employees/${id}?created=1`);
}

export async function updateEmployeeAction(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  const actor = await requireRole("HR");
  const input = values(form);
  try {
    await updateEmployee(getDb(), actor, id, input, bangkokToday(new Date()));
  } catch (error) {
    return failed(error, input);
  }
  return saved(id, "บันทึกข้อมูลแล้ว");
}

export async function addSalaryChangeAction(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  const actor = await requireRole("HR");
  const input = values(form);
  try {
    await addSalaryChange(getDb(), actor, id, input);
  } catch (error) {
    return failed(error, input);
  }
  return saved(id, "เพิ่มรายการเงินเดือนแล้ว");
}

export async function endEmploymentAction(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  const actor = await requireRole("HR");
  const input = values(form);
  try {
    await endEmployment(getDb(), actor, id, input);
  } catch (error) {
    return failed(error, input);
  }
  return saved(id, "บันทึกการพ้นสภาพแล้ว");
}
