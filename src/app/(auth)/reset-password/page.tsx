import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "antd";
import { Title } from "@/components/common/antd";
import { ResetPasswordForm } from "@/modules/identity/components/PasswordForms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ตั้งรหัสผ่านใหม่",
};

interface ResetPasswordPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";

  if (!token) {
    return (
      <div>
        <Title level={2} style={{ marginBottom: 16 }}>
          ลิงก์ไม่ถูกต้อง
        </Title>
        <Alert
          type="error"
          showIcon
          message="ลิงก์ตั้งรหัสผ่านไม่ถูกต้องหรือไม่สมบูรณ์"
          description="กรุณาขอลิงก์ใหม่จากผู้ดูแลระบบ หรือใช้หน้าลืมรหัสผ่าน"
          style={{ marginBottom: 16 }}
        />
        <p>
          <Link href="/forgot-password">ขอลิงก์ตั้งรหัสผ่านใหม่</Link>
        </p>
        <p>
          <Link href="/login">กลับไปหน้าเข้าสู่ระบบ</Link>
        </p>
      </div>
    );
  }

  return <ResetPasswordForm token={token} />;
}
