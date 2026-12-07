import Link from "next/link";
import { MessageState } from "@/components/states";
import { link } from "@/components/ui";

export default function NotFound() {
  return (
    <MessageState
      icon="search"
      title="ไม่พบหน้าที่ต้องการ"
      action={
        <Link href="/" className={link}>
          กลับหน้าแรก
        </Link>
      }
    />
  );
}
