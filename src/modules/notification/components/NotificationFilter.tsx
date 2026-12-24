"use client";

import { useRouter } from "next/navigation";
import { Segmented } from "antd";

export function NotificationFilter({ unreadOnly }: { unreadOnly: boolean }) {
  const router = useRouter();

  return (
    <Segmented
      aria-label="ตัวกรองการแจ้งเตือน"
      value={unreadOnly ? "unread" : "all"}
      options={[
        { value: "all", label: "ทั้งหมด" },
        { value: "unread", label: "ยังไม่อ่าน" },
      ]}
      onChange={(view) =>
        router.push(view === "unread" ? "/notifications?view=unread" : "/notifications")
      }
    />
  );
}
