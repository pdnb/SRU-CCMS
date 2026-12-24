"use client";

import { useActionState, useContext } from "react";
import { App } from "antd";
import { ActionDoneContext } from "@/components/common/action-context";
import { initialActionState, type ActionState } from "@/modules/identity/action-state";

export type ServerAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/** Long enough to read a sentence with a record number in it. */
const NOTICE_SECONDS = 5;

/**
 * `useActionState` that announces success as an application-wide message. It is
 * sent from inside the reducer: a success often removes the very form that
 * asked for it, and an effect in that form would never run.
 */
export function useAction(action: ServerAction, onSuccess?: () => void) {
  const { message } = App.useApp();
  const done = useContext(ActionDoneContext);

  return useActionState(async (previous: ActionState, data: FormData) => {
    const next = await action(previous, data);
    if (next.status === "success") {
      if (next.message) void message.success(next.message, NOTICE_SECONDS);
      onSuccess?.();
      done?.();
    }
    return next;
  }, initialActionState);
}

/** Asks before an action that is hard to undo. */
export function useConfirm() {
  const { modal } = App.useApp();

  return async (text: string, danger = false): Promise<boolean> =>
    modal.confirm({
      title: text,
      okText: "ยืนยัน",
      cancelText: "ยกเลิก",
      okButtonProps: { danger },
    });
}
