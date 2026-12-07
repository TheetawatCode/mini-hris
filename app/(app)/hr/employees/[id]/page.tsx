import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatDate } from "@/components/format";
import { Icon } from "@/components/icons";
import { MessageState } from "@/components/states";
import { EmployeeStatusBadge, InactiveAccountBadge } from "@/components/status-badge";
import { card } from "@/components/ui";
import { formatBaht } from "@/domain/money";
import { requirePageRole } from "@/server/auth/page";
import { getDb } from "@/server/db/client";
import { DEMO_ACCOUNT_PROTECTED, getEmployee, getEmployeeFormOptions } from "@/server/services/employees";
import { NotFoundError } from "@/server/services/errors";
import { bangkokToday } from "@/server/time";
import { EmployeeForm } from "../employee-form";
import { EndEmployment } from "../end-employment";
import { toFormOptions } from "../options";
import { SalaryForm } from "../salary-form";

export const metadata: Metadata = { title: "ข้อมูลพนักงาน · Mini HRIS" };

const iso = (date: Date) => date.toISOString().slice(0, 10);

export default async function EmployeePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const actor = await requirePageRole("HR");
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  const today = bangkokToday(new Date());

  const employee = await getEmployee(getDb(), actor, id, today).catch((error: unknown) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const options = toFormOptions(await getEmployeeFormOptions(getDb(), actor, today, id));
  // Keep a manager who has since left selectable, so saving other fields does not drop them.
  const { manager } = employee;
  if (manager && !options.managers.some((option) => option.id === manager.id)) {
    options.managers.push(...toFormOptions({ departments: [], managers: [manager] }).managers);
  }
  const name = `${employee.firstNameTh} ${employee.lastNameTh}`;

  return (
    <div className="space-y-(--space-4)">
      {created && (
        <p role="status" className="flex items-center gap-(--space-2) rounded-sm bg-success-tint px-(--space-3) py-(--space-2) text-success">
          <Icon name="check" className="size-4" />
          เพิ่มพนักงานแล้ว
        </p>
      )}

      <div className={`${card} flex flex-wrap items-center justify-between gap-(--space-3)`}>
        <div>
          <h2 className="text-heading">{name}</h2>
          <p className="text-body-sm text-ink-muted">
            <span className="font-mono">{employee.code}</span> · {employee.position}
          </p>
          <p className="mt-(--space-1) flex flex-wrap items-center gap-(--space-2)">
            <EmployeeStatusBadge status={employee.status} />
            {!employee.accountActive && <InactiveAccountBadge />}
            {employee.endDate && (
              <span className="text-body-sm text-ink-muted">ทำงานถึง {formatDate(employee.endDate)}</span>
            )}
          </p>
        </div>
        {!employee.endDate && !employee.isSelf && !employee.isDemoAccount && (
          <EndEmployment employeeId={employee.id} name={name} today={iso(today)} reports={employee._count.reports} />
        )}
      </div>

      {employee.isDemoAccount && (
        <p className="flex items-center gap-(--space-2) rounded-sm bg-warning-tint px-(--space-3) py-(--space-2) text-body-sm text-warning">
          <Icon name="alert" className="size-4" />
          {DEMO_ACCOUNT_PROTECTED}
        </p>
      )}

      <EmployeeForm
        version={employee.updatedAt.getTime()}
        options={options}
        locked={{
          email: employee.isDemoAccount ? "บัญชีสาธิต แก้ไขไม่ได้" : undefined,
          role: employee.isDemoAccount
            ? "บัญชีสาธิต แก้ไขไม่ได้"
            : employee.isSelf
              ? "เปลี่ยนบทบาทของตัวเองไม่ได้"
              : undefined,
        }}
        employee={{
          id: employee.id,
          code: employee.code,
          firstNameTh: employee.firstNameTh,
          lastNameTh: employee.lastNameTh,
          email: employee.email,
          departmentId: employee.departmentId,
          position: employee.position,
          role: employee.role ?? "EMPLOYEE",
          managerId: employee.managerId ?? "",
          startDate: iso(employee.startDate),
          ssoEnrolled: employee.ssoEnrolled,
        }}
      />

      <section aria-labelledby="salary-title" className={`${card} space-y-(--space-4)`}>
        <div>
          <h2 id="salary-title" className="text-title">
            ประวัติเงินเดือน
          </h2>
          <p className="text-body-sm text-ink-muted">รายการเดิมแก้ไขไม่ได้ การปรับเงินเดือนให้เพิ่มรายการใหม่</p>
        </div>
        {employee.salaryChanges.length === 0 ? (
          <MessageState icon="payroll" title="ยังไม่มีรายการเงินเดือน" />
        ) : (
          <table className="w-full text-left text-body-sm">
            <thead className="bg-surface text-caption text-ink-muted">
              <tr>
                <th scope="col" className="px-(--space-3) py-(--space-2)">
                  วันที่มีผล
                </th>
                <th scope="col" className="px-(--space-3) py-(--space-2) text-right">
                  เงินเดือนฐาน
                </th>
              </tr>
            </thead>
            <tbody>
              {employee.salaryChanges.map((change) => (
                <tr key={change.id} className="h-(--table-row) border-t border-hairline">
                  <td className="px-(--space-3)">
                    {formatDate(change.effectiveDate)}
                    {change.id === employee.currentSalaryChangeId && (
                      <span className="ml-(--space-2) rounded-pill bg-cobalt-tint px-(--space-2) text-caption text-cobalt">
                        ปัจจุบัน
                      </span>
                    )}
                  </td>
                  <td className="px-(--space-3) text-right font-mono text-figure">
                    {formatBaht(change.baseSalarySatang)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <SalaryForm employeeId={employee.id} rows={employee.salaryChanges.length} />
      </section>
    </div>
  );
}
