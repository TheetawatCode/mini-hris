import { z } from "zod";
import { parseBaht } from "@/domain/money";
import { ValidationError } from "./errors";

/** Highest salary accepted, in satang. Also keeps values well inside a Postgres int4. */
export const MAX_SALARY_SATANG = 10_000_000 * 100;

export const text = (label: string, max: number) =>
  z
    .string({ error: `กรุณากรอก${label}` })
    .trim()
    .min(1, `กรุณากรอก${label}`)
    .max(max, `${label}ยาวได้ไม่เกิน ${max} ตัวอักษร`);

/** An ISO calendar day, as the UTC-midnight Date that `@db.Date` columns use. */
export const isoDay = (label: string) =>
  z
    .string({ error: `กรุณาเลือก${label}` })
    .min(1, `กรุณาเลือก${label}`)
    .pipe(z.iso.date(`${label}ไม่ถูกต้อง`))
    .refine((value) => value >= "1950-01-01" && value <= "2100-12-31", `${label}ไม่ถูกต้อง`)
    .transform((value) => new Date(`${value}T00:00:00.000Z`));

const salary = z
  .string({ error: "กรุณากรอกเงินเดือนฐาน" })
  .trim()
  .min(1, "กรุณากรอกเงินเดือนฐาน")
  .transform((value, ctx) => {
    const satang = parseBaht(value);
    if (satang === null || satang <= 0 || satang > MAX_SALARY_SATANG) {
      ctx.addIssue({ code: "custom", message: "กรอกจำนวนเงินมากกว่า 0 ทศนิยมไม่เกิน 2 ตำแหน่ง เช่น 30,000" });
      return z.NEVER;
    }
    return satang;
  });

const profileShape = {
  code: text("รหัสพนักงาน", 20)
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9-]+$/, "รหัสพนักงานใช้ได้เฉพาะ A-Z, 0-9 และ -")),
  firstNameTh: text("ชื่อ", 100),
  lastNameTh: text("นามสกุล", 100),
  email: text("อีเมล", 200)
    .transform((value) => value.toLowerCase())
    .pipe(z.email("รูปแบบอีเมลไม่ถูกต้อง")),
  departmentId: z.string({ error: "กรุณาเลือกแผนก" }).min(1, "กรุณาเลือกแผนก"),
  position: text("ตำแหน่ง", 150),
  /** The role of the employee's account (User.role). */
  role: z.enum(["EMPLOYEE", "MANAGER", "HR"], { error: "กรุณาเลือกบทบาท" }),
  managerId: z
    .string()
    .optional()
    .transform((value) => value || null),
  startDate: isoDay("วันเริ่มงาน"),
  // A checkbox: present ("on") when ticked, absent otherwise.
  ssoEnrolled: z
    .string()
    .optional()
    .transform((value) => value === "on"),
};

export const employeeProfileSchema = z.object(profileShape);
export const newEmployeeSchema = z.object({ ...profileShape, baseSalary: salary });
export const salaryChangeSchema = z.object({ effectiveDate: isoDay("วันที่มีผล"), baseSalary: salary });
export const endEmploymentSchema = z.object({ endDate: isoDay("วันสุดท้ายของการทำงาน") });

/** The first message of each field. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
  return fieldErrors;
}

/** Parses `input` or throws ValidationError with the first message of each field. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new ValidationError(fieldErrorsOf(result.error));
}
