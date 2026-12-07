import { z } from "zod";
import { isoDay, text } from "./employee-schema";

const optionalHalf = z
  .enum(["", "MORNING", "AFTERNOON"], { error: "ช่วงเวลาไม่ถูกต้อง" })
  .optional()
  .transform((value) => (value ? value : null));

/** The leave form (submit or save as draft). Shape rules (half days, weekends) live in src/domain/leave. */
export const leaveFormSchema = z.object({
  leaveTypeId: z.string({ error: "กรุณาเลือกประเภทการลา" }).min(1, "กรุณาเลือกประเภทการลา"),
  startDate: isoDay("วันเริ่มลา"),
  endDate: isoDay("วันสิ้นสุด"),
  startHalf: optionalHalf,
  endHalf: optionalHalf,
  reason: text("เหตุผลการลา", 500),
});

export const approveSchema = z.object({
  note: z
    .string()
    .trim()
    .max(500, "หมายเหตุยาวได้ไม่เกิน 500 ตัวอักษร")
    .optional()
    .transform((value) => value || null),
});

/** A rejection must say why (SPEC §3.2, TEST_PLAN E4). */
export const rejectSchema = z.object({ note: text("เหตุผลที่ไม่อนุมัติ", 500) });
