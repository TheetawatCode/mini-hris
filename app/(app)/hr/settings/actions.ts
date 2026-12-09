"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { ForbiddenError, requireRole } from "@/server/auth";
import { businessToday } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { NotFoundError, ValidationError } from "@/server/services/errors";
import {
  createHoliday,
  deleteHoliday,
  deleteLeaveType,
  setLeaveTypeActive,
  updateHoliday,
  updateLeaveType,
} from "@/server/services/settings";
import type { FormState } from "@/components/form-state";

const values = (form: FormData) =>
  Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string"));

/** Turns a service failure into form state, keeping the lines that explain a refusal. */
function failed(error: unknown, input: Record<string, string>): FormState {
  unstable_rethrow(error);
  const state = { status: "error" as const, values: input, fieldErrors: {}, message: null };
  if (error instanceof ValidationError) {
    // The message of a field-level refusal that lists requests is shown with that list, above the buttons.
    const message = error.fieldErrors.form ?? (error.details.length ? Object.values(error.fieldErrors)[0] : null) ?? null;
    return { ...state, fieldErrors: error.fieldErrors, message, details: error.details };
  }
  if (error instanceof ForbiddenError || error instanceof NotFoundError) return { ...state, message: error.message };
  console.error(error);
  return { ...state, message: "บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง" };
}

function saved(message: string): FormState {
  revalidatePath("/hr/settings");
  return { status: "saved", values: {}, fieldErrors: {}, message };
}

async function run(form: FormData | null, work: (input: Record<string, string>) => Promise<unknown>, message: string) {
  const input = form ? values(form) : {};
  try {
    await work(input);
  } catch (error) {
    return failed(error, input);
  }
  return saved(message);
}

export async function updateLeaveTypeAction(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  const actor = await requireRole("HR");
  return run(form, (input) => updateLeaveType(getDb(), actor, id, input, businessToday()), "บันทึกประเภทการลาแล้ว");
}

export async function setLeaveTypeActiveAction(id: string, active: boolean): Promise<FormState> {
  const actor = await requireRole("HR");
  return run(null, () => setLeaveTypeActive(getDb(), actor, id, active), active ? "เปิดใช้งานแล้ว" : "ปิดใช้งานแล้ว");
}

export async function deleteLeaveTypeAction(id: string): Promise<FormState> {
  const actor = await requireRole("HR");
  return run(null, () => deleteLeaveType(getDb(), actor, id), "ลบประเภทการลาแล้ว");
}

export async function createHolidayAction(_prev: FormState, form: FormData): Promise<FormState> {
  const actor = await requireRole("HR");
  return run(form, (input) => createHoliday(getDb(), actor, input), "เพิ่มวันหยุดแล้ว");
}

export async function updateHolidayAction(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  const actor = await requireRole("HR");
  return run(form, (input) => updateHoliday(getDb(), actor, id, input), "บันทึกวันหยุดแล้ว");
}

export async function deleteHolidayAction(id: string): Promise<FormState> {
  const actor = await requireRole("HR");
  return run(null, () => deleteHoliday(getDb(), actor, id), "ลบวันหยุดแล้ว");
}
