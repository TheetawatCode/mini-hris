import type { Metadata } from "next";
import { requirePageRole } from "@/server/auth/page";
import { getDb } from "@/server/db/client";
import { getEmployeeFormOptions } from "@/server/services/employees";
import { bangkokToday } from "@/server/time";
import { EmployeeForm } from "../employee-form";
import { toFormOptions } from "../options";

export const metadata: Metadata = { title: "เพิ่มพนักงาน · Mini HRIS" };

export default async function NewEmployeePage() {
  const actor = await requirePageRole("HR");
  const options = await getEmployeeFormOptions(getDb(), actor, bangkokToday(new Date()));

  return (
    <div className="space-y-(--space-4)">
      <EmployeeForm options={toFormOptions(options)} />
      <p className="text-body-sm text-ink-muted">ระบบจะสร้างบัญชีที่ยังไม่เปิดใช้ พนักงานยังเข้าสู่ระบบไม่ได้</p>
    </div>
  );
}
