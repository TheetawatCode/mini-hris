import { z } from "zod";
import { isoDay, text } from "./employee-schema";

/** A whole number typed into a form, from `min` to `max`. */
const wholeNumber = (label: string, min: number, max: number) =>
  z
    .string({ error: `กรุณากรอก${label}` })
    .trim()
    .min(1, `กรุณากรอก${label}`)
    .regex(/^\d+$/, `${label}ต้องเป็นจำนวนเต็มตั้งแต่ ${min} ขึ้นไป`)
    .transform(Number)
    .pipe(z.number().min(min, `${label}ต้องไม่น้อยกว่า ${min}`).max(max, `${label}ต้องไม่เกิน ${max}`));

/** The leave type form. `code` is not editable: seed data and the dashboard refer to it. */
export const leaveTypeSchema = z.object({
  nameTh: text("ชื่อประเภทการลา", 100),
  daysPerYear: wholeNumber("สิทธิ์ต่อปี", 0, 366),
  // A checkbox: present ("on") when ticked, absent otherwise.
  paid: z
    .string()
    .optional()
    .transform((value) => value === "on"),
  minServiceMonths: wholeNumber("อายุงานขั้นต่ำ", 0, 600),
  // Empty: no attachment is ever required.
  requiresAttachmentAfterDays: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined)
    .pipe(wholeNumber("จำนวนวันที่ต้องแนบไฟล์", 1, 366).optional())
    .transform((value) => value ?? null),
});

export const holidaySchema = z.object({
  date: isoDay("วันที่"),
  nameTh: text("ชื่อวันหยุด", 100),
});
