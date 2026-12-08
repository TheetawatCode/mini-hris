import Link from "next/link";
import { MessageState } from "@/components/states";
import { link } from "@/components/ui";

export default function RunNotFound() {
  return (
    <MessageState
      icon="search"
      title="ไม่พบรอบเงินเดือน"
      action={
        <Link href="/hr/payroll" className={link}>
          กลับไปรายการรอบเงินเดือน
        </Link>
      }
    />
  );
}
