"use client";

import { useState } from "react";
import { Checkbox, Collapse, Flex, Tag, Typography } from "antd";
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

/** Permission modules start with the area of the system they belong to. */
const AREA_LABELS: Record<string, string> = {
  dashboard: "แดชบอร์ด",
  profile: "โปรไฟล์ของตนเอง",
  organization: "องค์กรและบุคลากร",
  work: "งาน แผน และโครงการ",
  helpdesk: "แจ้งปัญหา (Helpdesk)",
  assets: "ทรัพย์สินไอที",
  labs: "ห้องปฏิบัติการ",
  infrastructure: "โครงสร้างพื้นฐานและเหตุขัดข้อง",
  budget: "งบประมาณ",
  workload: "ภาระงานบุคลากร",
  calendar: "ปฏิทินและเวร",
  maintenance: "บำรุงรักษาเชิงป้องกัน",
  kpi: "ตัวชี้วัด (KPI)",
  reports: "รายงาน",
  system: "ผู้ดูแลระบบ",
};

function groupPermissions(permissions: PermissionOption[]) {
  const grouped = new Map<string, PermissionOption[]>();
  for (const permission of permissions) {
    const area = permission.module.split(".")[0]!;
    grouped.set(area, [...(grouped.get(area) ?? []), permission]);
  }
  const known = Object.keys(AREA_LABELS).filter((area) => grouped.has(area));
  const other = [...grouped.keys()].filter((area) => !(area in AREA_LABELS));
  return [...known, ...other].map((area) => ({
    area,
    label: AREA_LABELS[area] ?? area,
    items: grouped.get(area)!,
  }));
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
  return (
    <>
      {selected.map((code) => (
        <input key={code} type="hidden" name={name} value={code} />
      ))}
      <Collapse
        items={groupPermissions(permissions).map(({ area, label, items }) => {
          const codes = items.map((permission) => permission.code);
          const chosen = codes.filter((code) => selected.includes(code));
          const replace = (next: string[]) =>
            onChange([...selected.filter((code) => !codes.includes(code)), ...next]);

          return {
            key: area,
            label: (
              <Flex justify="space-between" gap={8}>
                <span>{label}</span>
                <Tag color={chosen.length > 0 ? "blue" : undefined}>
                  {chosen.length}/{items.length}
                </Tag>
              </Flex>
            ),
            children: (
              <Flex vertical gap={8}>
                {items.length > 1 ? (
                  <Checkbox
                    checked={chosen.length === codes.length}
                    indeterminate={chosen.length > 0 && chosen.length < codes.length}
                    onChange={(event) => replace(event.target.checked ? codes : [])}
                    disabled={disabled}
                  >
                    เลือกทั้งหมดในหมวดนี้
                  </Checkbox>
                ) : null}
                <Checkbox.Group
                  className={styles.permissions}
                  value={chosen}
                  onChange={replace}
                  disabled={disabled}
                  options={items.map((permission) => ({
                    value: permission.code,
                    label: permission.name,
                  }))}
                />
              </Flex>
            ),
          };
        })}
      />
    </>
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
