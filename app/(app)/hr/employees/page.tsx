import type { Metadata } from "next";
import Link from "next/link";
import { EmployeeStatusBadge, InactiveAccountBadge } from "@/components/status-badge";
import { formatDate } from "@/components/format";
import { Icon } from "@/components/icons";
import { MessageState } from "@/components/states";
import { buttonPrimary, buttonSecondary, card, control, link } from "@/components/ui";
import { requirePageRole } from "@/server/auth/page";
import { getDb } from "@/server/db/client";
import { type EmployeeFilters, getEmployeeFormOptions, listEmployees } from "@/server/services/employees";
import { bangkokToday } from "@/server/time";

export const metadata: Metadata = { title: "พนักงาน · Mini HRIS" };

type Search = Record<string, string | string[] | undefined>;

function readFilters(search: Search): EmployeeFilters {
  const one = (key: string) => (typeof search[key] === "string" ? search[key] : "");
  const status = one("status");
  return {
    q: one("q").slice(0, 100),
    departmentId: one("department"),
    status: status === "ACTIVE" || status === "ENDED" ? status : undefined,
  };
}

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await requirePageRole("HR");
  const filters = readFilters(await searchParams);
  const today = bangkokToday(new Date());
  const [employees, { departments }] = await Promise.all([
    listEmployees(getDb(), actor, filters, today),
    getEmployeeFormOptions(getDb(), actor, today),
  ]);
  const filtered = Boolean(filters.q || filters.departmentId || filters.status);
  const label = "text-body-sm font-medium";

  return (
    <div className="space-y-(--space-4)">
      <div className="flex justify-end">
        <Link href="/hr/employees/new" className={buttonPrimary}>
          เพิ่มพนักงาน
        </Link>
      </div>

      <form
        // Remount when the URL changes, so the fields always show the filters in effect.
        key={JSON.stringify(filters)}
        method="get"
        role="search"
        aria-label="ค้นหาพนักงาน"
        className={`${card} grid gap-(--space-3) md:grid-cols-[2fr_1fr_1fr_auto] md:items-end`}
      >
        <label className={label}>
          ค้นหา
          <input
            type="search"
            name="q"
            defaultValue={filters.q}
            placeholder="รหัส ชื่อ อีเมล หรือตำแหน่ง"
            className={control}
          />
        </label>
        <label className={label}>
          แผนก
          <select name="department" defaultValue={filters.departmentId} className={control}>
            <option value="">ทุกแผนก</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          สถานะ
          <select name="status" defaultValue={filters.status ?? ""} className={control}>
            <option value="">ทุกสถานะ</option>
            <option value="ACTIVE">ทำงานอยู่</option>
            <option value="ENDED">พ้นสภาพแล้ว</option>
          </select>
        </label>
        <button type="submit" className={buttonSecondary}>
          <Icon name="search" className="size-4" />
          ค้นหา
        </button>
      </form>

      <p role="status" className="text-body-sm text-ink-muted">
        พบ {employees.length} คน
      </p>

      {employees.length === 0 ? (
        <MessageState
          icon="employees"
          title={filtered ? "ไม่พบพนักงานตามเงื่อนไข" : "ยังไม่มีพนักงาน"}
          action={
            filtered ? (
              <Link href="/hr/employees" className={link}>
                ล้างตัวกรอง
              </Link>
            ) : undefined
          }
        >
          {filtered ? "ลองเปลี่ยนคำค้นหาหรือตัวกรอง" : "เริ่มจากปุ่มเพิ่มพนักงาน"}
        </MessageState>
      ) : (
        <div
          role="region"
          aria-label="ตารางพนักงาน"
          tabIndex={0}
          className="overflow-x-auto rounded-md border border-hairline bg-canvas shadow-card"
        >
          <table className="w-full min-w-[720px] text-left text-body-sm">
            <thead className="bg-surface text-caption text-ink-muted">
              <tr>
                {["รหัส", "ชื่อ-นามสกุล", "แผนก", "ตำแหน่ง", "สถานะ"].map((heading) => (
                  <th key={heading} scope="col" className="px-(--space-4) py-(--space-3)">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {employees.map((employee) => (
                <tr key={employee.id} className="h-(--table-row) border-t border-hairline">
                  <td className="px-(--space-4) font-mono">{employee.code}</td>
                  <td className="px-(--space-4)">
                    <Link
                      href={`/hr/employees/${employee.id}`}
                      className={`${link} inline-flex min-h-(--hit-min) items-center`}
                    >
                      {employee.firstNameTh} {employee.lastNameTh}
                    </Link>
                  </td>
                  <td className="px-(--space-4)">{employee.department.name}</td>
                  <td className="px-(--space-4)">{employee.position}</td>
                  <td className="px-(--space-4)">
                    <EmployeeStatusBadge status={employee.status} />
                    {!employee.accountActive && (
                      <span className="block">
                        <InactiveAccountBadge />
                      </span>
                    )}
                    {employee.endDate && (
                      <span className="block text-caption text-ink-muted">
                        ทำงานถึง {formatDate(employee.endDate)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
