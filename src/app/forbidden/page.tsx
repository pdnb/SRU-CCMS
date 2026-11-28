import type { Metadata } from "next";
import Link from "next/link";
import { Button, Result, Space } from "antd";

export const metadata: Metadata = {
  title: "ไม่มีสิทธิ์เข้าถึง",
};

export default function ForbiddenPage() {
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <Result
        status="403"
        title="403 — ไม่มีสิทธิ์เข้าถึง"
        subTitle="บัญชีของท่านไม่มีสิทธิ์เข้าถึงหน้านี้ หากเห็นว่าควรเข้าถึงได้ กรุณาติดต่อผู้ดูแลระบบ"
        extra={
          <Space>
            <Link href="/dashboard">
              <Button type="primary">กลับแดชบอร์ด</Button>
            </Link>
            <Link href="/login">
              <Button>ไปหน้าเข้าสู่ระบบ</Button>
            </Link>
          </Space>
        }
      />
    </main>
  );
}
