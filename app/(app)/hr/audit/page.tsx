import type { Metadata } from "next";
import Link from "next/link";
import { actionLabel, describeChanges } from "@/components/audit-format";
import { formatDate, formatPeriod } from "@/components/format";
import { Icon } from "@/components/icons";
import { MessageState } from "@/components/states";
import { buttonSecondary, card, control, link } from "@/components/ui";
import { injectFault } from "@/server/fault";
import { requirePageRole } from "@/server/auth/page";
import { parseIsoDay } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { listAuditLog } from "@/server/services/audit";
import { AuditRow } from "./audit-row";

export const metadata: Metadata = { title: "ประวัติรายการ · Mini HRIS" };

type Search = Record<string, string | string[] | undefined>;

const timestamp = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", {
  timeZone: "Asia/Bangkok",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

type Subject = Awaited<ReturnType<typeof listAuditLog>>["entries"][number]["subject"];

function subjectText(subject: Subject): string {
  if (!subject) return "—";
  if (subject.kind === "run") return `รอบ ${formatPeriod(subject.year, subject.month)}`;
  if (subject.kind === "person") return subject.name ?? "—";
  if (subject.kind === "label") return subject.text ?? "—";
  if (subject.kind === "holiday") return `${subject.name} · ${formatDate(subject.date)}`;
  const dates =
    subject.start.getTime() === subject.end.getTime()
      ? formatDate(subject.start)
      : `${formatDate(subject.start)} – ${formatDate(subject.end)}`;
  return `${subject.name ?? "—"} · ${dates}`;
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<Search> }) {
  const actor = await requirePageRole("HR");
  await injectFault("audit");
  const search = await searchParams;
  const one = (key: string) => (typeof search[key] === "string" ? search[key] : "");
  const text = { action: one("action"), actor: one("actor"), from: one("from"), to: one("to") };
  const data = await listAuditLog(getDb(), actor, {
    action: text.action,
    actorId: text.actor,
    from: parseIsoDay(text.from) ?? undefined,
    to: parseIsoDay(text.to) ?? undefined,
    page: Number(one("page")),
  });
  const filtered = Object.values(text).some(Boolean);
  const pageHref = (page: number) => {
    const query = new URLSearchParams(Object.entries(text).filter(([, value]) => value));
    query.set("page", String(page));
    return `/hr/audit?${query}`;
  };
  const label = "text-body-sm font-medium";

  return (
    <div className="space-y-(--space-4)">
      <form
        // Remount when the URL changes, so the fields always show the filters in effect.
        key={JSON.stringify(text)}
        method="get"
        role="search"
        aria-label="กรองประวัติรายการ"
        className={`${card} grid gap-(--space-3) sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto] lg:items-start`}
      >
        <label className={label}>
          ประเภทการกระทำ
          <select name="action" defaultValue={text.action} className={control}>
            <option value="">ทั้งหมด</option>
            {data.actions.map((action) => (
              <option key={action} value={action}>
                {actionLabel(action)}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          ผู้ทำ
          <select name="actor" defaultValue={text.actor} className={control}>
            <option value="">ทุกคน</option>
            {data.actors.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          ตั้งแต่วันที่
          <input type="date" name="from" defaultValue={text.from} className={control} />
          <span className="block text-caption text-ink-muted">{parseIsoDay(text.from) ? formatDate(parseIsoDay(text.from)!) : "ไม่จำกัด"}</span>
        </label>
        <label className={label}>
          ถึงวันที่
          <input type="date" name="to" defaultValue={text.to} className={control} />
          <span className="block text-caption text-ink-muted">{parseIsoDay(text.to) ? formatDate(parseIsoDay(text.to)!) : "ไม่จำกัด"}</span>
        </label>
        <button type="submit" className={`${buttonSecondary} lg:mt-[22px]`}>
          <Icon name="search" className="size-4" />
          กรอง
        </button>
      </form>

      <p role="status" className="text-body-sm text-ink-muted">
        พบ {data.total} รายการ · เวลาที่บันทึกเป็นเวลาจริง (เวลาไทย)
        {filtered && (
          <>
            {" · "}
            <Link href="/hr/audit" className={link}>
              ล้างตัวกรอง
            </Link>
          </>
        )}
      </p>

      {data.entries.length === 0 ? (
        <MessageState icon="audit" title={filtered ? "ไม่พบรายการตามเงื่อนไข" : "ยังไม่มีประวัติรายการ"}>
          {filtered ? "ลองเปลี่ยนตัวกรองหรือช่วงวันที่" : "รายการจะแสดงเมื่อมีการอนุมัติหรือแก้ไขข้อมูล"}
        </MessageState>
      ) : (
        <>
          <div role="region" aria-label="ตารางประวัติรายการ" tabIndex={0} className="overflow-x-auto rounded-md border border-hairline bg-canvas shadow-card">
            <table className="w-full min-w-[760px] text-left text-body-sm">
              <thead className="bg-surface text-caption text-ink-muted">
                <tr>
                  {["เวลา", "ผู้ทำ", "การกระทำ", "เกี่ยวกับ"].map((heading) => (
                    <th key={heading} scope="col" className="px-(--space-4) py-(--space-3)">
                      {heading}
                    </th>
                  ))}
                  <th scope="col" className="px-(--space-4) py-(--space-3)">
                    <span className="sr-only">รายละเอียด</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((entry) => (
                  <AuditRow
                    key={entry.id}
                    when={timestamp.format(entry.at)}
                    actor={entry.actorName}
                    action={actionLabel(entry.action)}
                    subject={subjectText(entry.subject)}
                    changes={describeChanges(entry.action, entry.before, entry.after, data.names)}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <nav aria-label="แบ่งหน้า" className="flex flex-wrap items-center justify-between gap-(--space-3)">
            <p className="text-body-sm text-ink-muted">
              หน้า {data.page} จาก {data.pages}
            </p>
            <div className="flex gap-(--space-2)">
              {data.page > 1 && (
                <Link href={pageHref(data.page - 1)} className={buttonSecondary}>
                  ก่อนหน้า
                </Link>
              )}
              {data.page < data.pages && (
                <Link href={pageHref(data.page + 1)} className={buttonSecondary}>
                  ถัดไป
                </Link>
              )}
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
