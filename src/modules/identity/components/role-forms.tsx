"use client";

import { useActionState, useState } from "react";
import { Checkbox, Input, Typography } from "antd";
import { FormFeedback } from "@/components/common/FormFeedback";
import { SubmitButton } from "@/components/common/SubmitButton";
import { initialActionState } from "@/modules/identity/action-state";
import {
  createRoleAction,
  setRolePermissionsAction,
  updateRoleAction,
} from "@/modules/identity/actions/role-actions";
import styles from "./auth-forms.module.css";

export interface PermissionOption {
  id: string;
  code: string;
  name: string;
  module: string;
  action: string;
}

function groupPermissions(
  permissions: PermissionOption[],
): Array<{ module: string; items: PermissionOption[] }> {
  const grouped = new Map<string, PermissionOption[]>();
  for (const permission of permissions) {
    const list = grouped.get(permission.module) ?? [];
    list.push(permission);
    grouped.set(permission.module, list);
  }
  return [...grouped.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([module, items]) => ({ module, items }));
}

function PermissionChecklist({
  permissions,
  selected,
  onChange,
  name,
  disabled = false,
}: {
  permissions: PermissionOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  name: string;
  disabled?: boolean;
}) {
  const groups = groupPermissions(permissions);
  const toggle = (code: string) => {
    onChange(
      selected.includes(code) ? selected.filter((item) => item !== code) : [...selected, code],
    );
  };

  return (
    <div>
      {selected.map((code) => (
        <input key={code} type="hidden" name={name} value={code} />
      ))}
      {groups.map((group) => (
        <div key={group.module} className={styles.field}>
          <Typography.Text strong style={{ fontSize: 13 }}>
            {group.module}
          </Typography.Text>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
              gap: "4px 8px",
            }}
          >
            {group.items.map((permission) => (
              <Checkbox
                key={permission.id}
                checked={selected.includes(permission.code)}
                onChange={() => toggle(permission.code)}
                disabled={disabled}
              >
                {permission.name}
              </Checkbox>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function RoleCreateForm({ permissions }: { permissions: PermissionOption[] }) {
  const [state, formAction] = useActionState(createRoleAction, initialActionState);
  const [selected, setSelected] = useState<string[]>([]);

  return (
    <div style={{ maxWidth: 860 }}>
      <FormFeedback state={state} />

      <form action={formAction} className={styles.form}>
        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="rc-code" className={styles.label}>
              รหัสบทบาท <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input id="rc-code" name="code" placeholder="เช่น IT_OFFICER" required />
          </div>
          <div className={styles.field}>
            <label htmlFor="rc-name" className={styles.label}>
              ชื่อบทบาท <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input id="rc-name" name="name" placeholder="เช่น เจ้าหน้าที่ไอที" required />
          </div>
        </div>

        <div className={styles.field}>
          <label htmlFor="rc-description" className={styles.label}>
            คำอธิบาย
          </label>
          <Input id="rc-description" name="description" />
        </div>

        <PermissionChecklist
          permissions={permissions}
          selected={selected}
          onChange={setSelected}
          name="permissionCodes"
        />

        <SubmitButton>สร้างบทบาท</SubmitButton>
      </form>
    </div>
  );
}

export function RoleEditForm({
  roleId,
  name,
  description,
}: {
  roleId: string;
  name: string;
  description: string;
}) {
  const [state, formAction] = useActionState(updateRoleAction, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="roleId" value={roleId} />
        <div className={styles.field}>
          <label htmlFor="re-name" className={styles.label}>
            ชื่อบทบาท
          </label>
          <Input id="re-name" name="name" defaultValue={name} required />
        </div>
        <div className={styles.field}>
          <label htmlFor="re-description" className={styles.label}>
            คำอธิบาย
          </label>
          <Input id="re-description" name="description" defaultValue={description} />
        </div>
        <SubmitButton block={false}>บันทึกข้อมูล</SubmitButton>
      </form>
    </div>
  );
}

export function RolePermissionsForm({
  roleId,
  roleCode,
  permissions,
  currentCodes,
}: {
  roleId: string;
  roleCode: string;
  permissions: PermissionOption[];
  currentCodes: string[];
}) {
  const [state, formAction] = useActionState(setRolePermissionsAction, initialActionState);
  const [selected, setSelected] = useState<string[]>(currentCodes);
  const isSuperAdmin = roleCode === "SUPER_ADMIN";

  return (
    <div>
      {isSuperAdmin ? (
        <Typography.Paragraph type="warning" style={{ fontSize: 13 }}>
          บทบาทผู้ดูแลระบบสูงสุดต้องมีสิทธิ์ครบทุกอย่างและแก้ไขไม่ได้
        </Typography.Paragraph>
      ) : null}

      <FormFeedback state={state} />

      <form action={formAction} className={styles.form}>
        <input type="hidden" name="roleId" value={roleId} />
        <PermissionChecklist
          permissions={permissions}
          selected={selected}
          onChange={setSelected}
          name="permissionCodes"
          disabled={isSuperAdmin}
        />
        {!isSuperAdmin ? <SubmitButton>บันทึกสิทธิ์</SubmitButton> : null}
      </form>
    </div>
  );
}
