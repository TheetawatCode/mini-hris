import type { Metadata } from "next";
import Link from "next/link";
import { formatPeriod } from "@/components/format";
import { Icon } from "@/components/icons";
import { MessageState } from "@/components/states";
import { LEAVE_STATUS } from "@/components/status-badge";
import { buttonSecondary } from "@/components/ui";
import { injectFault } from "@/server/fault";
import { requirePageUser } from "@/server/auth/page";
import { businessToday } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { type CalendarDay, type CalendarEntry, getTeamCalendar } from "@/server/services/calendar";

export const metadata: Metadata = { title: "ปฏิทินทีม · Mini HRIS" };

const WEEKDAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const HALF = { MORNING: "ครึ่งเช้า", AFTERNOON: "ครึ่งบ่าย" } as const;
// Words and icons come from the StatusBadge table; a pending request also gets a dashed border.
const STATUS = {
  APPROVED: { ...LEAVE_STATUS.APPROVED, border: "border-success" },
  PENDING: { ...LEAVE_STATUS.PENDING, border: "border-dashed border-warning" },
} as const;

const fullDate = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** "2026-12" → { year: 2026, month: 12 }. Anything else falls back to this month. */
function readMonth(value: string | string[] | undefined, today: Date) {
  const match = typeof value === "string" ? /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(value) : null;
  return match
    ? { year: Number(match[1]), month: Number(match[2]) }
    : { year: today.getUTCFullYear(), month: today.getUTCMonth() + 1 };
}

function monthHref(year: number, month: number) {
  const date = new Date(Date.UTC(year, month - 1, 1));
  return `/calendar?month=${date.toISOString().slice(0, 7)}`;
}

function Entry({ entry }: { entry: CalendarEntry }) {
  const { label, icon, tone, border } = STATUS[entry.status];
  return (
    <li data-testid="calendar-entry" data-status={entry.status} className={`rounded-sm border px-(--space-2) py-(--space-1) text-caption ${border} ${tone}`}>
      <span className="block break-words text-ink">{entry.name}</span>
      <span className="block text-ink">
        {entry.typeName ?? "ลา"}
        {entry.half && ` · ${HALF[entry.half]}`}
      </span>
      <span className="flex items-center gap-(--space-1)">
        <Icon name={icon} className="size-3.5" />
        {label}
      </span>
    </li>
  );
}

function Entries({ day }: { day: CalendarDay }) {
  if (day.entries.length === 0) return null;
  return (
    <ul className="mt-(--space-1) space-y-(--space-1)">
      {day.entries.map((entry) => (
        <Entry key={`${entry.leaveId}-${entry.half}`} entry={entry} />
      ))}
    </ul>
  );
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requirePageUser();
  await injectFault("calendar");
  const today = businessToday();
  const { year, month } = readMonth((await searchParams).month, today);
  const days = await getTeamCalendar(getDb(), actor, { year, month });
  const title = formatPeriod(year, month);
  const todayTime = today.getTime();

  const cells: (CalendarDay | null)[] = [...Array<null>(days[0]!.date.getUTCDay()).fill(null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  /** The narrow-screen list: only days with something to say. */
  const listed = days.filter((day) => day.holiday || day.entries.length > 0);
  const scope =
    actor.role === "HR" ? "ทุกคนในบริษัท" : actor.role === "MANAGER" ? "คุณและลูกทีมโดยตรง" : "คนในแผนกเดียวกับคุณ";

  return (
    <div className="space-y-(--space-4)">
      <div className="flex flex-wrap items-center justify-between gap-(--space-3)">
        <div>
          <h2 className="text-heading" aria-live="polite">
            {title}
          </h2>
          <p className="text-body-sm text-ink-muted">แสดง{scope}</p>
        </div>
        <nav aria-label="เลือกเดือน" className="flex flex-wrap gap-(--space-2)">
          <Link href={monthHref(year, month - 1)} className={buttonSecondary}>
            <Icon name="chevron" className="size-4 rotate-90" />
            เดือนก่อน
          </Link>
          <Link href="/calendar" className={buttonSecondary}>
            เดือนนี้
          </Link>
          <Link href={monthHref(year, month + 1)} className={buttonSecondary}>
            เดือนถัดไป
            <Icon name="chevron" className="size-4 -rotate-90" />
          </Link>
        </nav>
      </div>

      {days.every((day) => day.entries.length === 0) && (
        <MessageState icon="calendar" title="เดือนนี้ยังไม่มีวันลา">
          ใบลาที่อนุมัติแล้วหรือรออนุมัติจะแสดงในปฏิทิน
        </MessageState>
      )}

      <div className="rounded-md border border-hairline bg-canvas shadow-card max-md:hidden">
        <table className="w-full table-fixed text-left text-body-sm">
          <caption className="sr-only">ปฏิทินทีมเดือน{title}</caption>
          <thead className="bg-surface text-caption text-ink-muted">
            <tr>
              {WEEKDAYS.map((name) => (
                <th key={name} scope="col" className="px-(--space-2) py-(--space-2)">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, index) => (
              <tr key={index} className="border-t border-hairline">
                {week.map((day, column) => (
                  <td
                    key={column}
                    data-date={day?.date.toISOString().slice(0, 10)}
                    aria-current={day?.date.getTime() === todayTime ? "date" : undefined}
                    className={`h-24 border-hairline p-(--space-1) align-top not-first:border-l ${!day || day.weekend || day.holiday ? "bg-surface" : ""}`}
                  >
                    {day && (
                      <>
                        <p
                          className={`font-mono ${day.date.getTime() === todayTime ? "inline-block rounded-pill bg-cobalt px-(--space-2) text-on-navy" : "px-(--space-1)"}`}
                        >
                          {day.date.getUTCDate()}
                          {day.date.getTime() === todayTime && <span className="font-sans text-caption"> วันนี้</span>}
                        </p>
                        {day.holiday && <p className="px-(--space-1) text-caption text-ink-muted">วันหยุด: {day.holiday}</p>}
                        <Entries day={day} />
                      </>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {listed.length > 0 && (
        <ul aria-label={`วันลาและวันหยุดเดือน${title}`} className="space-y-(--space-3) md:hidden">
          {listed.map((day) => (
            <li
              key={day.date.getTime()}
              data-date={day.date.toISOString().slice(0, 10)}
              className="rounded-md border border-hairline bg-canvas p-(--space-4) shadow-card"
            >
              <h3 className="text-body font-medium">
                {fullDate.format(day.date)}
                {day.date.getTime() === todayTime && " (วันนี้)"}
              </h3>
              {day.holiday && <p className="text-body-sm text-ink-muted">วันหยุด: {day.holiday}</p>}
              <Entries day={day} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
