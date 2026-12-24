"use client";

import { Fragment, startTransition, useActionState, useState, type ReactNode } from "react";
import { Button } from "antd";
import { FormFeedback } from "@/components/common/FormFeedback";
import { initialActionState, type ActionState } from "@/modules/identity/action-state";

/**
 * Server Action form that keeps the user's input when the action fails.
 * React resets `<form action>` after every action, including rejected ones, so
 * submission is dispatched manually and the form is reset only when asked.
 */
export function ActionForm({
  action,
  fields = {},
  submitLabel,
  confirmText,
  resetOnSuccess = false,
  primary = true,
  danger = false,
  size,
  className,
  children,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  fields?: Record<string, string>;
  submitLabel: string;
  confirmText?: string;
  resetOnSuccess?: boolean;
  primary?: boolean;
  danger?: boolean;
  size?: "small" | "middle";
  className?: string;
  children?: ReactNode;
}) {
  const [state, formAction, isPending] = useActionState(action, initialActionState);
  const [handledState, setHandledState] = useState(state);
  const [round, setRound] = useState(0);

  // Remounts the fields instead of calling `form.reset()`, which leaves Ant
  // Design inputs (a password, for one) filled in.
  if (state !== handledState) {
    setHandledState(state);
    if (resetOnSuccess && state.status === "success") setRound(round + 1);
  }

  return (
    <div>
      <FormFeedback state={state} />
      {/* `action` still posts through the Server Action before hydration. */}
      <form
        action={formAction}
        className={className}
        onSubmit={(event) => {
          event.preventDefault();
          if (confirmText && !window.confirm(confirmText)) return;
          const data = new FormData(event.currentTarget);
          startTransition(() => formAction(data));
        }}
      >
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Fragment key={round}>{children}</Fragment>
        <div>
          <Button
            type={primary ? "primary" : "default"}
            htmlType="submit"
            danger={danger}
            size={size}
            // Not `loading`: its animated icon can stay in the DOM after a fast
            // reply, so an idle button keeps being announced as "loading".
            disabled={isPending}
            aria-busy={isPending}
          >
            {isPending ? "กำลังดำเนินการ…" : submitLabel}
          </Button>
        </div>
      </form>
    </div>
  );
}
