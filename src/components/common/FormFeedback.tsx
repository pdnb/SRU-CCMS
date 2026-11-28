"use client";

import { Alert } from "antd";
import type { ActionState } from "@/modules/identity/action-state";

export function FormFeedback({ state }: { state: ActionState }) {
  if (state.status === "idle" || !state.message) {
    return null;
  }

  return (
    <Alert
      type={state.status === "success" ? "success" : "error"}
      message={state.message}
      showIcon
      style={{ marginBottom: 16 }}
    />
  );
}

export function DevResetLink({ state }: { state: ActionState }) {
  if (!state.resetUrl) {
    return null;
  }

  return (
    <Alert
      type="info"
      showIcon
      style={{ marginTop: 16 }}
      message="ลิงก์สำหรับพัฒนา/ทดสอบ (แสดงเฉพาะ non-production)"
      description={
        <a href={state.resetUrl} target="_blank" rel="noreferrer">
          {state.resetUrl}
        </a>
      }
    />
  );
}
