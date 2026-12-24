"use client";

import { useState } from "react";
import { Checkbox, Typography } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { TextField } from "@/components/common/fields";
import {
  createRoleAction,
  setRolePermissionsAction,
  updateRoleAction,
} from "@/modules/identity/actions/role-actions";
import styles from "@/components/common/records.module.css";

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
    <div className={styles.form}>
      {selected.map((code) => (
        <input key={code} type="hidden" name={name} value={code} />
      ))}
      {groups.map((group) => (
        <div key={group.module} className={styles.field}>
          <span className={styles.label}>{group.module}</span>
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
  const [selected, setSelected] = useState<string[]>([]);

  return (
    <ActionForm action={createRoleAction} submitLabel="สร้างบทบาท" className={styles.form}>
      <div className={styles.grid}>
        <TextField
          id="rc-code"
          name="code"
          label="รหัสบทบาท"
          placeholder="เช่น IT_OFFICER"
          required
        />
        <TextField id="rc-name" name="name" label="ชื่อบทบาท" placeholder="เช่น เจ้าหน้าที่ไอที" required />
      </div>
      <TextField id="rc-description" name="description" label="คำอธิบาย" />
      <PermissionChecklist
        permissions={permissions}
        selected={selected}
        onChange={setSelected}
        name="permissionCodes"
      />
    </ActionForm>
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
  return (
    <ActionForm
      action={updateRoleAction}
      fields={{ roleId }}
      submitLabel="บันทึกข้อมูล"
      className={styles.form}
    >
      <TextField id="re-name" name="name" label="ชื่อบทบาท" defaultValue={name} required />
      <TextField
        id="re-description"
        name="description"
        label="คำอธิบาย"
        defaultValue={description}
      />
    </ActionForm>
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
  const [selected, setSelected] = useState<string[]>(currentCodes);
  const isSuperAdmin = roleCode === "SUPER_ADMIN";
  const checklist = (
    <PermissionChecklist
      permissions={permissions}
      selected={selected}
      onChange={setSelected}
      name="permissionCodes"
      disabled={isSuperAdmin}
    />
  );

  if (isSuperAdmin) {
    return (
      <div className={styles.form}>
        <Typography.Text type="warning">
          บทบาทผู้ดูแลระบบสูงสุดต้องมีสิทธิ์ครบทุกอย่างและแก้ไขไม่ได้
        </Typography.Text>
        {checklist}
      </div>
    );
  }

  return (
    <ActionForm
      action={setRolePermissionsAction}
      fields={{ roleId }}
      submitLabel="บันทึกสิทธิ์"
      className={styles.form}
    >
      {checklist}
    </ActionForm>
  );
}
