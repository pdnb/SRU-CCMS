import type { Metadata } from "next";
import { Result, Space } from "antd";
import { LinkButton } from "@/components/common/LinkButton";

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
            <LinkButton href="/dashboard" back type="primary">
              กลับแดชบอร์ด
            </LinkButton>
            <LinkButton href="/login">ไปหน้าเข้าสู่ระบบ</LinkButton>
          </Space>
        }
      />
    </main>
  );
}
