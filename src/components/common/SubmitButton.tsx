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
      size="large"
      htmlType="submit"
      block={block}
      danger={danger}
      // Not `loading`; see ActionForm.
      disabled={pending}
      aria-busy={pending}
    >
      {children}
    </Button>
  );
}
