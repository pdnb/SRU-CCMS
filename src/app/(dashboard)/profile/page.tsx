import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Col, Descriptions, Row, Space, Tag } from "antd";
import { Paragraph } from "@/components/common/antd";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { ChangePasswordForm } from "@/modules/identity/components/PasswordForms";
import { DATA_SCOPE_LABELS } from "@/modules/identity/permissions";
import { requirePageUser } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ข้อมูลส่วนตัว",
};

interface ProfilePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ProfilePage({ searchParams }: ProfilePageProps) {
  const access = await requirePageUser("/profile");
  const params = await searchParams;
  const mustChange = access.mustChangePassword || params.mustChange === "1";

  return (
    <>
      <PageHeader
        title="ข้อมูลส่วนตัว"
        description="ข้อมูลบัญชี บทบาท และการเปลี่ยนรหัสผ่านของท่าน"
        extra={
          <Link href="/dashboard">
            <Tag color="blue">กลับแดชบอร์ด</Tag>
          </Link>
        }
      />

      {mustChange ? (
        <Alert
          type="warning"
          showIcon
          message="กรุณาเปลี่ยนรหัสผ่านก่อนใช้งานระบบ"
          description="บัญชีนี้ถูกสร้างหรือตั้งรหัสผ่านชั่วคราวโดยผู้ดูแลระบบ ท่านต้องตั้งรหัสผ่านใหม่ของตนเอง"
          style={{ marginBottom: 16 }}
        />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <SectionCard title="ข้อมูลบัญชี">
            <Descriptions
              column={1}
              items={[
                { key: "name", label: "ชื่อที่แสดง", children: access.displayName },
                { key: "username", label: "ชื่อผู้ใช้", children: access.username ?? "—" },
                { key: "email", label: "อีเมล", children: access.email ?? "—" },
                {
                  key: "roles",
                  label: "บทบาท",
                  children:
                    access.roles.length > 0 ? (
                      <Space wrap>
                        {access.roles.map((role) => (
                          <Tag key={role.code} color="blue">
                            {role.name}
                          </Tag>
                        ))}
                      </Space>
                    ) : (
                      "ยังไม่ได้รับบทบาท"
                    ),
                },
                {
                  key: "scope",
                  label: "ขอบเขตข้อมูล",
                  children: DATA_SCOPE_LABELS[access.scope],
                },
                {
                  key: "permissions",
                  label: "จำนวนสิทธิ์",
                  children: `${access.permissions.length} รายการ`,
                },
              ]}
            />
          </SectionCard>
        </Col>

        <Col xs={24} xl={11}>
          <SectionCard title="เปลี่ยนรหัสผ่าน">
            <Paragraph type="secondary" style={{ marginBottom: 16 }}>
              เมื่อเปลี่ยนรหัสผ่านแล้ว ทุกเซสชันของท่านจะถูกยกเลิก และต้องเข้าสู่ระบบใหม่
            </Paragraph>
            <ChangePasswordForm />
          </SectionCard>
        </Col>
      </Row>
    </>
  );
}
