/** Turns AuditLog JSON into Thai words: field names, baht, Buddhist Era dates. Display only. */
import { formatBaht } from "@/domain/money";
import type { AuditNames } from "@/server/services/audit";
import { formatDate, formatLeaveDays, formatPeriod } from "./format";
import { LEAVE_STATUS, PAYROLL_STATUS } from "./status-badge";

export const ACTION_LABELS: Record<string, string> = {
  "leave.draft_create": "บันทึกร่างใบลา",
  "leave.draft_update": "แก้ไขร่างใบลา",
  "leave.submit": "ยื่นใบลา",
  "leave.cancel": "ยกเลิกใบลา",
  "leave.approve": "อนุมัติใบลา",
  "leave.reject": "ไม่อนุมัติใบลา",
  "employee.create": "เพิ่มพนักงาน",
  "employee.update": "แก้ไขข้อมูลพนักงาน",
  "employee.end": "บันทึกการพ้นสภาพ",
  "salary.change": "ปรับเงินเดือนฐาน",
  "user.role_change": "เปลี่ยนบทบาท",
  "payroll.create": "สร้างรอบเงินเดือน",
  "payroll.calculate": "คำนวณเงินเดือน",
  "payroll.approve": "อนุมัติรอบเงินเดือน",
  "payroll.lock": "ปิดรอบเงินเดือน",
  "leaveType.update": "แก้ไขประเภทการลา",
  "leaveType.deactivate": "ปิดใช้งานประเภทการลา",
  "leaveType.activate": "เปิดใช้งานประเภทการลา",
  "leaveType.delete": "ลบประเภทการลา",
  "holiday.create": "เพิ่มวันหยุด",
  "holiday.update": "แก้ไขวันหยุด",
  "holiday.delete": "ลบวันหยุด",
};

export const actionLabel = (action: string) => ACTION_LABELS[action] ?? action;

export const FIELD_LABELS: Record<string, string> = {
  code: "รหัสพนักงาน",
  firstNameTh: "ชื่อ",
  lastNameTh: "นามสกุล",
  email: "อีเมล",
  departmentId: "แผนก",
  position: "ตำแหน่ง",
  managerId: "หัวหน้า",
  startDate: "วันเริ่ม",
  endDate: "วันสิ้นสุด",
  ssoEnrolled: "เข้าประกันสังคม (ม.33)",
  role: "บทบาท",
  baseSalarySatang: "เงินเดือนฐาน",
  effectiveDate: "วันที่มีผล",
  leaveTypeId: "ประเภทการลา",
  startHalf: "ช่วงเวลาวันแรก",
  endHalf: "ช่วงเวลาวันสุดท้าย",
  workingDays: "จำนวนวันทำงาน",
  reason: "เหตุผลการลา",
  status: "สถานะ",
  attachment: "ไฟล์แนบ",
  note: "หมายเหตุของผู้อนุมัติ",
  period: "งวด",
  payslips: "จำนวนสลิป",
  grossSatang: "เงินได้รวม",
  netSatang: "จ่ายสุทธิรวม",
  calculatedById: "ผู้คำนวณ",
  approvedById: "ผู้อนุมัติ",
  date: "วันที่",
  nameTh: "ชื่อ",
  daysPerYear: "สิทธิ์ต่อปี (วัน)",
  paid: "รับค่าจ้าง",
  minServiceMonths: "อายุงานขั้นต่ำ (เดือน)",
  requiresAttachmentAfterDays: "ต้องแนบไฟล์ตั้งแต่ (วัน)",
  active: "ใช้งาน",
};

const VALUES: Record<string, Record<string, string>> = {
  role: { EMPLOYEE: "พนักงาน", MANAGER: "หัวหน้า", HR: "HR" },
  startHalf: { MORNING: "ครึ่งเช้า", AFTERNOON: "ครึ่งบ่าย" },
  endHalf: { MORNING: "ครึ่งเช้า", AFTERNOON: "ครึ่งบ่าย" },
};

// The words of the StatusBadge table, so the audit log never drifts from the badges.
const words = (table: Record<string, { label: string }>): Record<string, string> =>
  Object.fromEntries(Object.entries(table).map(([status, { label }]) => [status, label]));
const LEAVE_STATUS_WORDS = words(LEAVE_STATUS);
const PAYROLL_STATUS_WORDS = words(PAYROLL_STATUS);

const REFERENCES: Record<string, keyof AuditNames> = {
  departmentId: "departments",
  managerId: "employees",
  leaveTypeId: "leaveTypes",
  calculatedById: "users",
  approvedById: "users",
};

const EMPTY = "—";

function formatValue(action: string, key: string, value: unknown, names: AuditNames): string {
  if (value === null || value === undefined || value === "") {
    // A null half means the whole day.
    return key === "startHalf" || key === "endHalf" ? "เต็มวัน" : EMPTY;
  }
  if (typeof value === "boolean") return value ? "ใช่" : "ไม่ใช่";
  if (key.endsWith("Satang") && Number.isSafeInteger(value) && (value as number) >= 0) return formatBaht(value as number);
  if (typeof value !== "string") return typeof value === "object" ? JSON.stringify(value) : String(value);
  const reference = REFERENCES[key];
  if (reference) return names[reference][value] ?? "(ไม่พบข้อมูล)";
  if (key === "status") return (action.startsWith("payroll.") ? PAYROLL_STATUS_WORDS : LEAVE_STATUS_WORDS)[value] ?? value;
  if (key === "workingDays") return formatLeaveDays(value);
  const period = key === "period" ? /^(\d{4})-(\d{2})$/.exec(value) : null;
  if (period) return formatPeriod(Number(period[1]), Number(period[2]));
  // Only date fields: free text that looks like a date stays as typed.
  if ((key.endsWith("Date") || key === "date") && /^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(new Date(`${value}T00:00:00.000Z`));
  return VALUES[key]?.[value] ?? value;
}

export type AuditChange = { key: string; label: string; before: string | null; after: string | null; changed: boolean };

const record = (json: unknown): Record<string, unknown> =>
  json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : {};

/**
 * One line per field of before and after, in the order of FIELD_LABELS (the database does not keep the
 * order the fields were written in). A side that did not record the field is null.
 */
export function describeChanges(action: string, before: unknown, after: unknown, names: AuditNames): AuditChange[] {
  const old = record(before);
  const next = record(after);
  const order = Object.keys(FIELD_LABELS);
  const rank = (key: string) => (order.indexOf(key) + 1 || order.length + 1);
  const keys = [...new Set([...Object.keys(old), ...Object.keys(next)])].sort((a, b) => rank(a) - rank(b));
  return keys.map((key) => {
    const was = key in old ? formatValue(action, key, old[key], names) : null;
    const is = key in next ? formatValue(action, key, next[key], names) : null;
    return {
      key,
      // endDate of an employee is their last working day.
      label: action === "employee.end" && key === "endDate" ? "วันสุดท้ายของการทำงาน" : (FIELD_LABELS[key] ?? key),
      before: was,
      after: is,
      changed: was !== null && is !== null && was !== is,
    };
  });
}
