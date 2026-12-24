"use client";

import { useState } from "react";
import { Checkbox, Input, Space, Typography } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { Field, TextField } from "@/components/common/fields";
import { createUserAction, updateUserAction } from "@/modules/identity/actions/user-actions";
import styles from "@/components/common/records.module.css";

export interface RoleOption {
  id: string;
  code: string;
  name: string;
  isSystem: boolean;
}

const DEFAULT_STAFF_ROLE = "STAFF";

export function UserCreateForm({ roles }: { roles: RoleOption[] }) {
  const [roleIds, setRoleIds] = useState<string[]>(
    roles.some((role) => role.code === DEFAULT_STAFF_ROLE)
      ? [roles.find((role) => role.code === DEFAULT_STAFF_ROLE)!.id]
      : [],
  );

  const toggle = (id: string) => {
    setRoleIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  return (
    <ActionForm action={createUserAction} submitLabel="สร้างผู้ใช้" className={styles.form}>
      <div className={styles.grid}>
        <TextField
          id="cu-username"
          name="username"
          label="ชื่อผู้ใช้"
          autoComplete="off"
          placeholder="เช่น somchai"
          required
        />
        <Field
          id="cu-password"
          label="รหัสผ่านชั่วคราว"
          hint="ผู้ใช้จะถูกบังคับให้เปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก"
          required
        >
          <Input.Password id="cu-password" name="password" autoComplete="new-password" required />
        </Field>
        <TextField
          id="cu-displayName"
          name="displayName"
          label="ชื่อที่แสดง"
          placeholder="เช่น สมชาย ใจดี"
          required
        />
        <TextField
          id="cu-email"
          name="email"
          label="อีเมล"
          type="email"
          autoComplete="off"
          placeholder="somchai@sru.ac.th"
        />
        <TextField id="cu-firstName" name="firstName" label="ชื่อจริง" />
        <TextField id="cu-lastName" name="lastName" label="นามสกุล" />
        <TextField id="cu-phone" name="phone" label="เบอร์โทร" />
        <TextField id="cu-positionTitle" name="positionTitle" label="ตำแหน่ง" />
      </div>

      <div className={styles.field} role="group" aria-labelledby="cu-roles">
        <span id="cu-roles" className={styles.label}>
          บทบาท
          <span aria-hidden="true" className={styles.required}>
            {" *"}
          </span>
        </span>
        <Space orientation="vertical" size={4}>
          {roles.map((role) => (
            <Checkbox
              key={role.id}
              checked={roleIds.includes(role.id)}
              onChange={() => toggle(role.id)}
            >
              {role.name} <Typography.Text type="secondary">({role.code})</Typography.Text>
            </Checkbox>
          ))}
        </Space>
        {roleIds.map((id) => (
          <input key={id} type="hidden" name="roleIds" value={id} />
        ))}
        {roleIds.length === 0 ? (
          <Typography.Text type="danger">กรุณาเลือกอย่างน้อย 1 บทบาท</Typography.Text>
        ) : null}
      </div>
    </ActionForm>
  );
}

export interface UserEditData {
  userId: string;
  displayName: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  positionTitle: string;
}

export function UserEditForm({ data }: { data: UserEditData }) {
  return (
    <ActionForm
      action={updateUserAction}
      fields={{ userId: data.userId }}
      submitLabel="บันทึกข้อมูล"
      className={styles.form}
    >
      <div className={styles.grid}>
        <TextField
          id="eu-displayName"
          name="displayName"
          label="ชื่อที่แสดง"
          defaultValue={data.displayName}
          required
        />
        <TextField id="eu-email" name="email" label="อีเมล" type="email" defaultValue={data.email} />
        <TextField id="eu-firstName" name="firstName" label="ชื่อจริง" defaultValue={data.firstName} />
        <TextField id="eu-lastName" name="lastName" label="นามสกุล" defaultValue={data.lastName} />
        <TextField id="eu-phone" name="phone" label="เบอร์โทร" defaultValue={data.phone} />
        <TextField
          id="eu-positionTitle"
          name="positionTitle"
          label="ตำแหน่ง"
          defaultValue={data.positionTitle}
        />
      </div>
    </ActionForm>
  );
}
