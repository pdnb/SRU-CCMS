"use client";

import { useActionState } from "react";
import { Button, type ButtonProps } from "antd";
import { FormFeedback } from "@/components/common/FormFeedback";
import { initialActionState, type ActionState } from "@/modules/identity/action-state";

/**
 * Generic confirmation-aware form for small server actions (delete/deactivate).
 * Uses a native confirm dialog before submitting to prevent accidental clicks.
 */
export function ConfirmActionForm({
  action,
  confirmText,
  fields,
  label,
  danger = false,
  size,
  type,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  confirmText: string;
  fields: Record<string, string>;
  label: string;
  danger?: boolean;
  size?: ButtonProps["size"];
  type?: ButtonProps["type"];
}) {
  const [state, formAction, isPending] = useActionState(action, initialActionState);

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm(confirmText)) {
          event.preventDefault();
        }
      }}
    >
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {/* Ant Design buttons default to type="button", which never submits. */}
      <Button htmlType="submit" type={type} danger={danger} size={size} loading={isPending}>
        {label}
      </Button>
      <FormFeedback state={state} />
    </form>
  );
}
