"use client";

import { ReloadOutlined } from "@ant-design/icons";
import { Button } from "antd";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function RefreshButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      icon={<ReloadOutlined />}
      loading={isPending}
      onClick={() => {
        startTransition(() => {
          router.refresh();
        });
      }}
    >
      ตรวจสอบใหม่
    </Button>
  );
}
