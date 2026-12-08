import Link from "next/link";
import { MessageState } from "@/components/states";
import { link } from "@/components/ui";

/** Also what someone else's payslip looks like: it is not theirs to know it exists. */
export default function PayslipNotFound() {
  return (
    <MessageState
      icon="search"
      title="ไม่พบสลิปเงินเดือน"
      action={
        <Link href="/payslips" className={link}>
          กลับไปสลิปของฉัน
        </Link>
      }
    />
  );
}
