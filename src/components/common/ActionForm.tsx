"use client";

import { Fragment, startTransition, useRef, useState, type ReactNode } from "react";
import { Button, Form, type FormInstance } from "antd";
import { FormFeedback } from "@/components/common/FormFeedback";
import { useAction, useConfirm, type ServerAction } from "@/components/common/useAction";

/**
 * Server Action form that keeps the user's input when the action fails.
 * React resets `<form action>` after every action, including rejected ones, so
 * submission is dispatched manually and the form is reset only when asked.
 * What is posted is read from the DOM, not from Ant Design's own form values.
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
  action: ServerAction;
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
  const formRef = useRef<FormInstance & { nativeElement?: HTMLElement }>(null);
  const [round, setRound] = useState(0);
  const confirm = useConfirm();
  const [state, formAction, isPending] = useAction(action, () => {
    if (!resetOnSuccess) return;
    formRef.current?.resetFields();
    // Remounts the controls that the form does not manage, such as checkboxes.
    setRound((current) => current + 1);
  });

  const submit = async () => {
    const element = formRef.current?.nativeElement;
    if (!(element instanceof HTMLFormElement) || isPending) return;
    const data = new FormData(element);
    if (confirmText && !(await confirm(confirmText, danger))) return;
    startTransition(() => formAction(data));
  };

  return (
    <div>
      {state.status === "error" ? <FormFeedback state={state} /> : null}
      <Form
        ref={formRef}
        // Queues a click that comes before hydration; `onFinish` handles the rest.
        action={formAction as unknown as string}
        layout="vertical"
        // A field that is remounted takes its new default, not its old value.
        preserve={false}
        scrollToFirstError={{ focus: true }}
        className={className}
        onFinish={submit}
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
      </Form>
    </div>
  );
}
