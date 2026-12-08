"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import type { FormState } from "@/components/form-state";
import { ForbiddenError, requireRole, requireUser } from "@/server/auth";
import { businessToday } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { NotFoundError, ValidationError } from "@/server/services/errors";
import {
  type AttachmentUpload,
  type LeavePreview,
  approveLeave,
  cancelLeave,
  previewLeave,
  rejectLeave,
  saveLeaveDraft,
  submitLeave,
} from "@/server/services/leave";

const values = (form: FormData) =>
  Object.fromEntries([...form].filter((entry): entry is [string, string] => typeof entry[1] === "string"));

function failed(error: unknown, input: Record<string, string>): FormState {
  unstable_rethrow(error);
  const state = { status: "error" as const, values: input, fieldErrors: {}, message: null };
  if (error instanceof ValidationError) {
    return {
      ...state,
      fieldErrors: error.fieldErrors,
      message: error.fieldErrors.form ?? "กรุณาตรวจสอบข้อมูลที่ไฮไลต์",
    };
  }
  if (error instanceof ForbiddenError || error instanceof NotFoundError) return { ...state, message: error.message };
  console.error(error);
  return { ...state, message: "บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง" };
}

async function upload(form: FormData): Promise<AttachmentUpload | null> {
  const file = form.get("attachment");
  if (!(file instanceof File) || file.size === 0) return null;
  return { fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

/** Submit, or save as draft (button `intent=draft`). `id` is the draft being edited, if any. */
export async function saveLeaveAction(id: string | null, _prev: FormState, form: FormData): Promise<FormState> {
  const actor = await requireUser();
  const input = values(form);
  const draft = input.intent === "draft";
  try {
    const file = await upload(form);
    if (draft) await saveLeaveDraft(getDb(), actor, input, file, id);
    else await submitLeave(getDb(), actor, input, file, id);
  } catch (error) {
    return failed(error, input);
  }
  revalidatePath("/leave");
  revalidatePath("/leave/approvals");
  redirect(draft ? "/leave?saved=draft" : "/leave?saved=submitted");
}

/** Live working days and balance for the form. Read-only. */
export async function previewLeaveAction(input: Record<string, string>, draftId: string | null): Promise<LeavePreview | null> {
  const actor = await requireUser();
  try {
    return await previewLeave(getDb(), actor, input, draftId);
  } catch (error) {
    console.error(error);
    return null;
  }
}

export async function cancelLeaveAction(id: string): Promise<FormState> {
  const actor = await requireUser();
  try {
    await cancelLeave(getDb(), actor, id, businessToday());
  } catch (error) {
    return failed(error, {});
  }
  revalidatePath("/leave");
  revalidatePath("/leave/approvals");
  redirect("/leave?saved=cancelled");
}

export async function decideLeaveAction(id: string, _prev: FormState, form: FormData): Promise<FormState> {
  const actor = await requireRole("MANAGER", "HR");
  const input = values(form);
  const approve = input.decision === "approve";
  try {
    if (approve) await approveLeave(getDb(), actor, id, input);
    else await rejectLeave(getDb(), actor, id, input);
  } catch (error) {
    return failed(error, input);
  }
  revalidatePath("/leave/approvals");
  revalidatePath("/leave");
  redirect(`/leave/approvals?done=${approve ? "approved" : "rejected"}`);
}
