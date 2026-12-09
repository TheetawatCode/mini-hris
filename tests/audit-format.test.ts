import { describe, expect, it } from "vitest";
import { actionLabel, describeChanges } from "@/components/audit-format";

const names = {
  departments: { d1: "ฝ่ายขาย" },
  employees: { e1: "ทดสอบ สมมติ" },
  leaveTypes: { t1: "ลาป่วย" },
  users: { u1: "ผู้ใช้ สมมติ" },
};

describe("audit log wording", () => {
  it("names fields in Thai, money in baht, dates in Buddhist Era", () => {
    const rows = describeChanges(
      "salary.change",
      { effectiveDate: "2026-01-01", baseSalarySatang: 3_000_000 },
      { effectiveDate: "2026-07-01", baseSalarySatang: 4_000_050 },
      names,
    );
    expect(rows).toEqual([
      { key: "baseSalarySatang", label: "เงินเดือนฐาน", before: "฿ 30,000.00", after: "฿ 40,000.50", changed: true },
      { key: "effectiveDate", label: "วันที่มีผล", before: "1 ม.ค. 2569", after: "1 ก.ค. 2569", changed: true },
    ]);
  });

  it("shows names for ids and words for codes", () => {
    const rows = describeChanges(
      "leave.submit",
      null,
      { leaveTypeId: "t1", startHalf: null, workingDays: "2.0", status: "PENDING", attachment: null },
      names,
    );
    expect(rows.map((row) => [row.before, row.after])).toEqual([
      [null, "ลาป่วย"],
      [null, "เต็มวัน"],
      [null, "2 วัน"],
      [null, "รออนุมัติ"],
      [null, "—"],
    ]);
  });

  it("words a payroll status as the payroll pages do", () => {
    const [period, status] = describeChanges("payroll.create", null, { period: "2026-12", status: "LOCKED" }, names).toSorted(
      (a, b) => a.key.localeCompare(b.key),
    );
    expect([period?.after, status?.after]).toEqual(["ธันวาคม 2569", "ปิดรอบแล้ว"]);
  });

  it("leaves free text alone and falls back to the raw key and action", () => {
    expect(describeChanges("leave.reject", {}, { note: "2026-01-01", extra: 3 }, names).map((row) => [row.label, row.after])).toEqual([
      ["หมายเหตุของผู้อนุมัติ", "2026-01-01"],
      ["extra", "3"],
    ]);
    expect(actionLabel("something.new")).toBe("something.new");
  });

  it("words settings changes: leave types and holidays", () => {
    expect(actionLabel("leaveType.deactivate")).toBe("ปิดใช้งานประเภทการลา");
    expect(actionLabel("holiday.create")).toBe("เพิ่มวันหยุด");
    expect(
      describeChanges(
        "leaveType.update",
        { nameTh: "ลาพักร้อน", daysPerYear: 6, paid: true, requiresAttachmentAfterDays: null },
        { nameTh: "ลาพักร้อน", daysPerYear: 10, paid: false, requiresAttachmentAfterDays: 3 },
        names,
      ).filter((row) => row.changed),
    ).toEqual([
      { key: "daysPerYear", label: "สิทธิ์ต่อปี (วัน)", before: "6", after: "10", changed: true },
      { key: "paid", label: "รับค่าจ้าง", before: "ใช่", after: "ไม่ใช่", changed: true },
      { key: "requiresAttachmentAfterDays", label: "ต้องแนบไฟล์ตั้งแต่ (วัน)", before: "—", after: "3", changed: true },
    ]);
    expect(describeChanges("holiday.create", null, { date: "2027-01-06", nameTh: "วันหยุดพิเศษ" }, names)).toEqual([
      { key: "date", label: "วันที่", before: null, after: "6 ม.ค. 2570", changed: false },
      { key: "nameTh", label: "ชื่อ", before: null, after: "วันหยุดพิเศษ", changed: false },
    ]);
  });
});
