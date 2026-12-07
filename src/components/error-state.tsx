"use client";

import { useEffect } from "react";
import { MessageState } from "./states";
import { buttonPrimary } from "./ui";

/** Body of every error.tsx. */
export function ErrorState({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert">
      <MessageState
        icon="alert"
        title="โหลดข้อมูลไม่สำเร็จ"
        action={
          <button type="button" onClick={() => retry()} className={buttonPrimary}>
            ลองใหม่
          </button>
        }
      >
        กรุณาลองอีกครั้ง หากยังไม่ได้ให้ติดต่อฝ่ายบุคคล
      </MessageState>
    </div>
  );
}
