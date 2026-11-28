"use client";

import type { ReactNode } from "react";
import { Button } from "antd";
import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  block = true,
  danger = false,
}: {
  children: ReactNode;
  block?: boolean;
  danger?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <Button
      type="primary"
      htmlType="submit"
      block={block}
      danger={danger}
      loading={pending}
      disabled={pending}
    >
      {children}
    </Button>
  );
}
