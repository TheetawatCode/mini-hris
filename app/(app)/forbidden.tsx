import Link from "next/link";
import { MessageState } from "@/components/states";
import { link } from "@/components/ui";

export default function Forbidden() {
  return (
    <MessageState
      icon="alert"
      title="403 · คุณไม่มีสิทธิ์เข้าหน้านี้"
      action={
        <Link href="/" className={link}>
          กลับหน้าแรก
        </Link>
      }
    >
      หากคิดว่าควรเข้าได้ กรุณาติดต่อฝ่ายบุคคล
    </MessageState>
  );
}
