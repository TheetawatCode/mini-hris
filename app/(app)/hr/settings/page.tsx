import type { Metadata } from "next";
import { formatDate } from "@/components/format";
import { Icon } from "@/components/icons";
import { MessageState } from "@/components/states";
import { buttonSecondary, card, control } from "@/components/ui";
import { requirePageRole } from "@/server/auth/page";
import { businessToday } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { injectFault } from "@/server/fault";
import { getSettings } from "@/server/services/settings";
import { AddHoliday, HolidayActions, LeaveTypeActions } from "./settings-forms";

export const metadata: Metadata = { title: "ตั้งค่า · Mini HRIS" };

const cell = "px-(--space-4) py-(--space-3)";
const head = `${cell} font-medium`;
const iso = (date: Date) => date.toISOString().slice(0, 10);
const weekday = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "UTC", weekday: "long" });

function ActiveBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-(--space-1) whitespace-nowrap rounded-pill px-(--space-2) text-caption ${
        active ? "bg-success-tint text-success" : "bg-surface text-ink-muted"
      }`}
    >
      <Icon name={active ? "check" : "ended"} className="size-3.5" />
      {active ? "ใช้งาน" : "ปิดใช้งาน"}
    </span>
  );
}

function ClosedBadge() {
  return (
    <span className="inline-flex items-center gap-(--space-1) whitespace-nowrap rounded-pill bg-surface px-(--space-2) text-caption text-ink-muted">
      <Icon name="lock" className="size-3.5" />
      ปิดรอบแล้ว
    </span>
  );
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const actor = await requirePageRole("HR");
  await injectFault("settings");
  const thisYear = businessToday().getUTCFullYear();
  const asked = Number((await searchParams).year);
  const year = Number.isInteger(asked) && asked >= 1950 && asked <= 2100 ? asked : thisYear;
  const data = await getSettings(getDb(), actor, year);
  const years = [...new Set([...data.holidayYears, thisYear, thisYear + 1, year])].toSorted((a, b) => a - b);

  return (
    <div className="space-y-(--space-8)">
      <section aria-labelledby="types-title" className="space-y-(--space-3)">
        <div>
          <h2 id="types-title" className="text-heading">
            ประเภทการลา
          </h2>
          <p className="text-body-sm text-ink-muted">
            ประเภทที่มีใบลาแล้วลบไม่ได้ ให้ปิดใช้งานแทน: ยื่นใหม่ไม่ได้ แต่ใบลาเดิมยังอยู่ครบ
          </p>
        </div>
        {data.leaveTypes.length === 0 ? (
          <MessageState icon="settings" title="ยังไม่มีประเภทการลา">
            ประเภทการลาเริ่มต้นมาจากข้อมูลตั้งต้นของระบบ
          </MessageState>
        ) : (
          <div role="region" aria-label="ตารางประเภทการลา" tabIndex={0} className="overflow-x-auto rounded-md border border-hairline bg-canvas shadow-card">
            <table className="w-full min-w-[880px] text-left text-body-sm">
              <thead className="bg-surface text-caption text-ink-muted">
                <tr>
                  <th scope="col" className={head}>ประเภท</th>
                  <th scope="col" className={`${head} text-right`}>สิทธิ์ต่อปี</th>
                  <th scope="col" className={head}>รับค่าจ้าง</th>
                  <th scope="col" className={`${head} text-right`}>อายุงานขั้นต่ำ</th>
                  <th scope="col" className={`${head} text-right`}>ต้องแนบไฟล์ตั้งแต่</th>
                  <th scope="col" className={head}>สถานะ</th>
                  <th scope="col" className={head}>
                    <span className="sr-only">การจัดการ</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.leaveTypes.map((type) => (
                  <tr key={type.id} data-testid="leave-type-row" className="border-t border-hairline align-top">
                    <td className={cell}>
                      {type.nameTh}
                      <span className="block text-caption text-ink-muted">
                        {type.code} · ใบลา {type.requestCount} ใบ
                      </span>
                    </td>
                    <td className={`${cell} text-right font-mono`}>{type.paid ? `${type.daysPerYear} วัน` : "ไม่จำกัด"}</td>
                    <td className={cell}>{type.paid ? "รับค่าจ้าง" : "ไม่รับค่าจ้าง"}</td>
                    <td className={`${cell} text-right font-mono`}>{type.minServiceMonths} เดือน</td>
                    <td className={`${cell} text-right font-mono`}>
                      {type.requiresAttachmentAfterDays === null ? "—" : `${type.requiresAttachmentAfterDays} วัน`}
                    </td>
                    <td className={cell}>
                      <ActiveBadge active={type.active} />
                    </td>
                    <td className={cell}>
                      <LeaveTypeActions type={type} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="holidays-title" className="space-y-(--space-3)">
        <div className="flex flex-wrap items-end justify-between gap-(--space-3)">
          <div>
            <h2 id="holidays-title" className="text-heading">
              วันหยุด ปี {year + 543}
            </h2>
            <p className="text-body-sm text-ink-muted">
              {data.closedThrough
                ? `ปิดรอบเงินเดือนถึง ${formatDate(data.closedThrough)} วันหยุดก่อนหน้านั้นแก้ไขไม่ได้`
                : "ยังไม่มีรอบเงินเดือนที่ปิดแล้ว"}
              {" · "}วันที่มีใบลารออนุมัติหรืออนุมัติแล้วทับอยู่ เพิ่มหรือลบวันหยุดไม่ได้
            </p>
          </div>
          <form method="get" role="search" aria-label="เลือกปี" className="flex items-end gap-(--space-2)">
            <label className="text-body-sm font-medium">
              ปี
              <select name="year" defaultValue={year} className={control}>
                {years.map((option) => (
                  <option key={option} value={option}>
                    {option + 543}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={buttonSecondary}>
              แสดง
            </button>
          </form>
        </div>

        <div className={card}>
          <AddHoliday total={data.holidayCount} />
        </div>

        {data.holidays.length === 0 ? (
          <MessageState icon="calendar" title={`ยังไม่มีวันหยุดในปี ${year + 543}`}>
            เพิ่มวันหยุดด้านบน วันหยุดจะไม่นับเป็นวันลา
          </MessageState>
        ) : (
          <div role="region" aria-label={`ตารางวันหยุดปี ${year + 543}`} tabIndex={0} className="overflow-x-auto rounded-md border border-hairline bg-canvas shadow-card">
            <table className="w-full min-w-[640px] text-left text-body-sm">
              <thead className="bg-surface text-caption text-ink-muted">
                <tr>
                  <th scope="col" className={head}>วันที่</th>
                  <th scope="col" className={head}>ชื่อวันหยุด</th>
                  <th scope="col" className={head}>
                    <span className="sr-only">การจัดการ</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.holidays.map((holiday) => {
                  const label = `${weekday.format(holiday.date)} ${formatDate(holiday.date)}`;
                  return (
                    <tr key={holiday.id} data-testid="holiday-row" className="border-t border-hairline align-top">
                      <td className={`${cell} whitespace-nowrap`}>{label}</td>
                      <td className={cell}>{holiday.nameTh}</td>
                      <td className={`${cell} text-right`}>
                        {holiday.locked ? (
                          <ClosedBadge />
                        ) : (
                          <HolidayActions holiday={{ id: holiday.id, date: iso(holiday.date), nameTh: holiday.nameTh, label }} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
