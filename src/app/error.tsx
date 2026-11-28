"use client";

import { useEffect } from "react";
import { Button, Result } from "antd";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The digest is safe to surface in server logs; no user data is logged.
    console.error("Unhandled route error", error.digest ?? "no-digest");
  }, [error]);

  return (
    <Result
      status="500"
      title="เกิดข้อผิดพลาด"
      subTitle="ระบบไม่สามารถแสดงหน้านี้ได้ กรุณาลองใหม่อีกครั้ง หรือติดต่อผู้ดูแลระบบ"
      extra={
        <Button type="primary" onClick={reset}>
          ลองใหม่
        </Button>
      }
    />
  );
}
