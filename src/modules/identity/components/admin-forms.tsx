"use client";

import { useActionState, useState } from "react";
import { Checkbox, Input, Space, Typography } from "antd";
import { FormFeedback } from "@/components/common/FormFeedback";
import { SubmitButton } from "@/components/common/SubmitButton";
import { initialActionState } from "@/modules/identity/action-state";
import { createUserAction, updateUserAction } from "@/modules/identity/actions/user-actions";
import styles from "./auth-forms.module.css";

export interface RoleOption {
  id: string;
  code: string;
  name: string;
  isSystem: boolean;
}

const DEFAULT_STAFF_ROLE = "STAFF";

export function UserCreateForm({ roles }: { roles: RoleOption[] }) {
  const [state, formAction] = useActionState(createUserAction, initialActionState);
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
    <div style={{ maxWidth: 720 }}>
      <FormFeedback state={state} />

      <form action={formAction} className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="cu-username" className={styles.label}>
            ชื่อผู้ใช้ <span style={{ color: "#ff4d4f" }}>*</span>
          </label>
          <Input
            id="cu-username"
            name="username"
            autoComplete="off"
            placeholder="เช่น somchai"
            required
          />
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="cu-displayName" className={styles.label}>
              ชื่อที่แสดง <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input id="cu-displayName" name="displayName" placeholder="เช่น สมชาย ใจดี" required />
          </div>
          <div className={styles.field}>
            <label htmlFor="cu-email" className={styles.label}>
              อีเมล
            </label>
            <Input
              id="cu-email"
              name="email"
              type="email"
              autoComplete="off"
              placeholder="somchai@sru.ac.th"
            />
          </div>
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="cu-firstName" className={styles.label}>
              ชื่อจริง
            </label>
            <Input id="cu-firstName" name="firstName" />
          </div>
          <div className={styles.field}>
            <label htmlFor="cu-lastName" className={styles.label}>
              นามสกุล
            </label>
            <Input id="cu-lastName" name="lastName" />
          </div>
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="cu-phone" className={styles.label}>
              เบอร์โทร
            </label>
            <Input id="cu-phone" name="phone" />
          </div>
          <div className={styles.field}>
            <label htmlFor="cu-positionTitle" className={styles.label}>
              ตำแหน่ง
            </label>
            <Input id="cu-positionTitle" name="positionTitle" />
          </div>
        </div>

        <div className={styles.field}>
          <label htmlFor="cu-password" className={styles.label}>
            รหัสผ่านชั่วคราว <span style={{ color: "#ff4d4f" }}>*</span>
          </label>
          <Input.Password id="cu-password" name="password" autoComplete="new-password" required />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            ผู้ใช้จะถูกบังคับให้เปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก
          </Typography.Text>
        </div>

        <div className={styles.field}>
          <span className={styles.label}>
            บทบาท <span style={{ color: "#ff4d4f" }}>*</span>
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
            <Typography.Text type="danger" style={{ fontSize: 12 }}>
              กรุณาเลือกอย่างน้อย 1 บทบาท
            </Typography.Text>
          ) : null}
        </div>

        <SubmitButton>สร้างผู้ใช้</SubmitButton>
      </form>
    </div>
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
  const [state, formAction] = useActionState(updateUserAction, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />

      <form action={formAction} className={styles.form}>
        <input type="hidden" name="userId" value={data.userId} />

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="eu-displayName" className={styles.label}>
              ชื่อที่แสดง
            </label>
            <Input
              id="eu-displayName"
              name="displayName"
              defaultValue={data.displayName}
              required
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="eu-email" className={styles.label}>
              อีเมล
            </label>
            <Input id="eu-email" name="email" type="email" defaultValue={data.email} />
          </div>
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="eu-firstName" className={styles.label}>
              ชื่อจริง
            </label>
            <Input id="eu-firstName" name="firstName" defaultValue={data.firstName} />
          </div>
          <div className={styles.field}>
            <label htmlFor="eu-lastName" className={styles.label}>
              นามสกุล
            </label>
            <Input id="eu-lastName" name="lastName" defaultValue={data.lastName} />
          </div>
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="eu-phone" className={styles.label}>
              เบอร์โทร
            </label>
            <Input id="eu-phone" name="phone" defaultValue={data.phone} />
          </div>
          <div className={styles.field}>
            <label htmlFor="eu-positionTitle" className={styles.label}>
              ตำแหน่ง
            </label>
            <Input id="eu-positionTitle" name="positionTitle" defaultValue={data.positionTitle} />
          </div>
        </div>

        <SubmitButton>บันทึกข้อมูล</SubmitButton>
      </form>
    </div>
  );
}
