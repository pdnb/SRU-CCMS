"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Alert, Button, Divider, Input, Typography } from "antd";
import { GoogleOutlined, LockOutlined, UserOutlined } from "@ant-design/icons";
import { FormFeedback } from "@/components/common/FormFeedback";
import { SubmitButton } from "@/components/common/SubmitButton";
import { initialActionState } from "@/modules/identity/action-state";
import { googleLoginAction, loginAction } from "@/modules/identity/actions/auth-actions";
import styles from "./auth-forms.module.css";

interface LoginFormProps {
  callbackUrl: string;
  googleEnabled: boolean;
  notice?: string;
  noticeType?: "error" | "warning" | "success";
}

export function LoginForm({
  callbackUrl,
  googleEnabled,
  notice,
  noticeType = "error",
}: LoginFormProps) {
  const [state, formAction] = useActionState(loginAction, initialActionState);

  return (
    <div>
      <header className={styles.header}>
        <Typography.Title level={2} className={styles.title}>
          เข้าสู่ระบบ
        </Typography.Title>
        <Typography.Paragraph type="secondary" className={styles.subtitle}>
          ใช้บัญชีผู้ใช้ของศูนย์คอมพิวเตอร์ หรือบัญชี Google ของมหาวิทยาลัย
        </Typography.Paragraph>
      </header>

      {notice ? (
        <Alert type={noticeType} showIcon message={notice} style={{ marginBottom: 16 }} />
      ) : null}

      <FormFeedback state={state} />

      <form action={formAction} className={styles.form}>
        <input type="hidden" name="callbackUrl" value={callbackUrl} />

        <div className={styles.field}>
          <label htmlFor="login-username" className={styles.label}>
            ชื่อผู้ใช้หรืออีเมล
          </label>
          <Input
            id="login-username"
            name="username"
            size="large"
            autoComplete="username"
            prefix={<UserOutlined />}
            placeholder="เช่น somchai หรือ somchai@sru.ac.th"
            required
            autoFocus
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="login-password" className={styles.label}>
            รหัสผ่าน
          </label>
          <Input.Password
            id="login-password"
            name="password"
            size="large"
            autoComplete="current-password"
            prefix={<LockOutlined />}
            placeholder="รหัสผ่าน"
            required
          />
        </div>

        <div className={styles.linkRow}>
          <Link href="/forgot-password">ลืมรหัสผ่าน?</Link>
        </div>

        <SubmitButton>เข้าสู่ระบบ</SubmitButton>
      </form>

      {googleEnabled ? (
        <>
          <Divider plain className={styles.divider}>
            หรือ
          </Divider>
          <form action={googleLoginAction}>
            <input type="hidden" name="callbackUrl" value={callbackUrl} />
            <Button type="default" size="large" block htmlType="submit" icon={<GoogleOutlined />}>
              เข้าสู่ระบบด้วย Google Workspace
            </Button>
          </form>
        </>
      ) : null}

      <p className={styles.hint}>หากไม่สามารถเข้าสู่ระบบได้ กรุณาติดต่อผู้ดูแลระบบศูนย์คอมพิวเตอร์</p>
    </div>
  );
}
