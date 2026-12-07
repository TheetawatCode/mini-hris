import Link from "next/link";
import { MessageState } from "@/components/states";
import { link } from "@/components/ui";

export default function EmployeeNotFound() {
  return (
    <MessageState
      icon="search"
      title="ไม่พบพนักงาน"
      action={
        <Link href="/hr/employees" className={link}>
          กลับไปรายการพนักงาน
        </Link>
      }
    />
  );
}
