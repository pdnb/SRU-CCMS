"use client";

import { startTransition } from "react";
import { Button, type ButtonProps } from "antd";
import { FormFeedback } from "@/components/common/FormFeedback";
import { useAction, useConfirm, type ServerAction } from "@/components/common/useAction";

/** A single button that asks first, then runs a small Server Action. */
export function ConfirmActionForm({
  action,
  confirmText,
  fields,
  label,
  danger = false,
  size,
  type,
}: {
  action: ServerAction;
  confirmText: string;
  fields: Record<string, string>;
  label: string;
  danger?: boolean;
  size?: ButtonProps["size"];
  type?: ButtonProps["type"];
}) {
  const [state, formAction, isPending] = useAction(action);
  const confirm = useConfirm();

  return (
    <form
      action={formAction}
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        if (!(await confirm(confirmText, danger))) return;
        startTransition(() => formAction(data));
      }}
    >
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {/* Ant Design buttons default to type="button", which never submits. */}
      <Button
        htmlType="submit"
        type={type}
        danger={danger}
        size={size}
        disabled={isPending}
        aria-busy={isPending}
      >
        {label}
      </Button>
      {state.status === "error" ? <FormFeedback state={state} /> : null}
    </form>
  );
}
