"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Input, Typography } from "antd";
import { LockOutlined, UserOutlined } from "@ant-design/icons";
import { DevResetLink, FormFeedback } from "@/components/common/FormFeedback";
import { SubmitButton } from "@/components/common/SubmitButton";
import {
  changePasswordAction,
  requestPasswordResetAction,
  resetPasswordAction,
} from "@/modules/identity/actions/auth-actions";
import { initialActionState } from "@/modules/identity/action-state";
import styles from "./auth-forms.module.css";

function FormHeader({ title, description }: { title: string; description: string }) {
  return (
    <header className={styles.header}>
      <Typography.Title level={2} className={styles.title}>
        {title}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className={styles.subtitle}>
        {description}
      </Typography.Paragraph>
    </header>
  );
}

export function ForgotPasswordForm() {
  const [state, formAction] = useActionState(requestPasswordResetAction, initialActionState);

  return (
    <div>
      <FormHeader
        title="ลืมรหัสผ่าน"
        description="กรอกชื่อผู้ใช้หรืออีเมลที่ผูกกับบัญชี ระบบจะสร้างลิงก์ตั้งรหัสผ่านใหม่ให้"
      />

      <FormFeedback state={state} />

      <form action={formAction} className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="forgot-identifier" className={styles.label}>
            ชื่อผู้ใช้หรืออีเมล
          </label>
          <Input
            id="forgot-identifier"
            name="identifier"
            size="large"
            autoComplete="username"
            prefix={<UserOutlined />}
            placeholder="เช่น somchai หรือ somchai@sru.ac.th"
            required
            autoFocus
          />
        </div>

        <SubmitButton>สร้างลิงก์ตั้งรหัสผ่านใหม่</SubmitButton>
      </form>

      <DevResetLink state={state} />

      <p className={styles.hint}>
        <Link href="/login">กลับไปหน้าเข้าสู่ระบบ</Link>
      </p>
    </div>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction] = useActionState(resetPasswordAction, initialActionState);

  return (
    <div>
      <FormHeader
        title="ตั้งรหัสผ่านใหม่"
        description="รหัสผ่านต้องยาวอย่างน้อย 10 ตัวอักษร และมีตัวพิมพ์เล็ก ตัวพิมพ์ใหญ่ ตัวเลข หรืออักขระพิเศษอย่างน้อย 3 ประเภท"
      />

      <FormFeedback state={state} />

      {state.redirectTo ? (
        <p className={styles.hint}>
          <Link href={state.redirectTo}>ไปที่หน้าเข้าสู่ระบบ</Link>
        </p>
      ) : (
        <form action={formAction} className={styles.form}>
          <input type="hidden" name="token" value={token} />

          <div className={styles.field}>
            <label htmlFor="reset-password" className={styles.label}>
              รหัสผ่านใหม่
            </label>
            <Input.Password
              id="reset-password"
              name="newPassword"
              size="large"
              autoComplete="new-password"
              prefix={<LockOutlined />}
              required
              autoFocus
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="reset-confirm" className={styles.label}>
              ยืนยันรหัสผ่านใหม่
            </label>
            <Input.Password
              id="reset-confirm"
              name="confirmPassword"
              size="large"
              autoComplete="new-password"
              prefix={<LockOutlined />}
              required
            />
          </div>

          <SubmitButton>บันทึกรหัสผ่านใหม่</SubmitButton>
        </form>
      )}

      <p className={styles.hint}>
        <Link href="/login">กลับไปหน้าเข้าสู่ระบบ</Link>
      </p>
    </div>
  );
}

export function ChangePasswordForm() {
  const [state, formAction] = useActionState(changePasswordAction, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />

      {state.redirectTo ? (
        <p className={styles.hint}>
          <Link href={state.redirectTo}>ไปที่หน้าเข้าสู่ระบบ</Link>
        </p>
      ) : (
        <form action={formAction} className={styles.form}>
          <div className={styles.field}>
            <label htmlFor="current-password" className={styles.label}>
              รหัสผ่านปัจจุบัน
            </label>
            <Input.Password
              id="current-password"
              name="currentPassword"
              autoComplete="current-password"
              prefix={<LockOutlined />}
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="new-password" className={styles.label}>
              รหัสผ่านใหม่
            </label>
            <Input.Password
              id="new-password"
              name="newPassword"
              autoComplete="new-password"
              prefix={<LockOutlined />}
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="confirm-password" className={styles.label}>
              ยืนยันรหัสผ่านใหม่
            </label>
            <Input.Password
              id="confirm-password"
              name="confirmPassword"
              autoComplete="new-password"
              prefix={<LockOutlined />}
              required
            />
          </div>

          <SubmitButton>เปลี่ยนรหัสผ่าน</SubmitButton>
        </form>
      )}
    </div>
  );
}
