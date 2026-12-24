"use client";

import { useActionState, useState } from "react";
import { Button, Checkbox, Input, Typography } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { ConfirmActionForm } from "@/components/common/ConfirmActionForm";
import { DevResetLink, FormFeedback } from "@/components/common/FormFeedback";
import { Field } from "@/components/common/fields";
import { initialActionState } from "@/modules/identity/action-state";
import {
  adminResetPasswordAction,
  assignRolesAction,
  forceSignOutAction,
  generateResetLinkAction,
  setUserStatusAction,
  unlockUserAction,
} from "@/modules/identity/actions/user-actions";
import type { RoleOption } from "./admin-forms";
import styles from "@/components/common/records.module.css";

export interface RoleAssignment {
  roleId: string;
  code: string;
  name: string;
  scope: "ALL" | "DEPARTMENT" | "TEAM" | "SELF";
}

const SCOPE_LABELS: Record<string, string> = {
  ALL: "ทั้งระบบ",
  DEPARTMENT: "ระดับหน่วยงาน",
  TEAM: "ระดับทีม",
  SELF: "เฉพาะตนเอง",
};

export function RoleAssignmentForm({
  userId,
  roles,
  assigned,
}: {
  userId: string;
  roles: RoleOption[];
  assigned: Array<{ roleId: string; scope: "ALL" | "DEPARTMENT" | "TEAM" | "SELF" }>;
}) {
  const [selection, setSelection] = useState<
    Record<string, "ALL" | "DEPARTMENT" | "TEAM" | "SELF">
  >(() => Object.fromEntries(assigned.map((item) => [item.roleId, item.scope])));

  const toggle = (roleId: string) => {
    setSelection((current) => {
      const next = { ...current };
      if (roleId in next) {
        delete next[roleId];
      } else {
        next[roleId] = "ALL";
      }
      return next;
    });
  };

  const setScope = (roleId: string, scope: "ALL" | "DEPARTMENT" | "TEAM" | "SELF") => {
    setSelection((current) => ({ ...current, [roleId]: scope }));
  };

  return (
    <ActionForm
      action={assignRolesAction}
      fields={{
        userId,
        assignments: JSON.stringify(
          Object.entries(selection).map(([roleId, scope]) => ({ roleId, scope })),
        ),
      }}
      submitLabel="บันทึกบทบาท"
      className={styles.form}
    >
      <span className={styles.meta}>การกำหนดบทบาทใหม่จะยกเลิกเซสชันของผู้ใช้รายนี้ทันที</span>
      {roles.map((role) => (
        <div key={role.id} className={styles.roleRow}>
          <Checkbox checked={role.id in selection} onChange={() => toggle(role.id)}>
            {role.name} <Typography.Text type="secondary">({role.code})</Typography.Text>
          </Checkbox>
          {role.id in selection ? (
            <select
              className={styles.control}
              aria-label={`ขอบเขตข้อมูลของ ${role.name}`}
              value={selection[role.id]}
              onChange={(event) =>
                setScope(role.id, event.target.value as "ALL" | "DEPARTMENT" | "TEAM" | "SELF")
              }
            >
              {Object.entries(SCOPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      ))}
    </ActionForm>
  );
}

export function ToggleStatusForm({
  userId,
  currentStatus,
}: {
  userId: string;
  currentStatus: "ACTIVE" | "INACTIVE";
}) {
  const nextStatus = currentStatus === "ACTIVE" ? "INACTIVE" : "ACTIVE";
  return (
    <ConfirmActionForm
      action={setUserStatusAction}
      confirmText={
        nextStatus === "INACTIVE" ? "ยืนยันปิดใช้งานบัญชีนี้? ผู้ใช้จะไม่สามารถเข้าสู่ระบบได้" : "ยืนยันเปิดใช้งานบัญชีนี้?"
      }
      fields={{ userId, status: nextStatus }}
      label={nextStatus === "INACTIVE" ? "ปิดใช้งานบัญชี" : "เปิดใช้งานบัญชี"}
      danger={nextStatus === "INACTIVE"}
      type={nextStatus === "INACTIVE" ? "primary" : "default"}
    />
  );
}

export function UnlockUserForm({ userId }: { userId: string }) {
  return (
    <ConfirmActionForm
      action={unlockUserAction}
      confirmText="ยืนยันปลดล็อกบัญชีนี้?"
      fields={{ userId }}
      label="ปลดล็อกบัญชี"
    />
  );
}

export function ForceSignOutForm({ userId }: { userId: string }) {
  return (
    <ConfirmActionForm
      action={forceSignOutAction}
      confirmText="ยืนยันยกเลิกเซสชันทั้งหมดของผู้ใช้รายนี้?"
      fields={{ userId }}
      label="บังคับออกจากระบบ"
    />
  );
}

export function AdminResetPasswordForm({ userId }: { userId: string }) {
  return (
    <ActionForm
      action={adminResetPasswordAction}
      fields={{ userId }}
      submitLabel="ตั้งรหัสผ่านชั่วคราว"
      className={styles.form}
      resetOnSuccess
    >
      <Field id="arp-password" label="รหัสผ่านชั่วคราวใหม่" required>
        <Input.Password id="arp-password" name="password" autoComplete="new-password" required />
      </Field>
      <Field id="arp-confirm" label="ยืนยันรหัสผ่าน" required>
        <Input.Password
          id="arp-confirm"
          name="confirmPassword"
          autoComplete="new-password"
          required
        />
      </Field>
    </ActionForm>
  );
}

export function GenerateResetLinkForm({ userId }: { userId: string }) {
  const [state, formAction] = useActionState(generateResetLinkAction, initialActionState);

  return (
    <div>
      <Typography.Paragraph type="secondary">
        สร้างลิงก์ตั้งรหัสผ่านใหม่แบบใช้ครั้งเดียว (หมดอายุ 60 นาที) เพื่อส่งให้ผู้ใช้ทางช่องทางที่ปลอดภัย
      </Typography.Paragraph>
      <form action={formAction}>
        <input type="hidden" name="userId" value={userId} />
        <Button htmlType="submit">สร้างลิงก์ตั้งรหัสผ่านใหม่</Button>
      </form>
      <FormFeedback state={state} />
      <DevResetLink state={state} />
    </div>
  );
}
