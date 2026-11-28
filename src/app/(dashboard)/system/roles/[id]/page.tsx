import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Button, Col, Row, Space, Tag } from "antd";
import { Paragraph, Text } from "@/components/common/antd";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { getRoleDetail, listPermissions } from "@/modules/identity/role-service";
import { RoleEditForm, RolePermissionsForm } from "@/modules/identity/components/role-forms";
import { ConfirmActionForm } from "@/components/common/ConfirmActionForm";
import { deleteRoleAction } from "@/modules/identity/actions/role-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "รายละเอียดบทบาท",
};

interface RoleDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function RoleDetailPage({ params, searchParams }: RoleDetailPageProps) {
  const access = await requirePagePermission("system.roles.read", "/system/roles");
  const { id } = await params;
  const search = await searchParams;

  let role;
  try {
    role = await getRoleDetail(id);
  } catch {
    notFound();
  }

  const permissions = await listPermissions();
  const currentCodes = role.permissions.map((entry) => entry.permission.code);

  return (
    <>
      <PageHeader
        title={role.name}
        description={role.code}
        extra={
          <Space>
            {role.isSystem ? <Tag color="gold">บทบาทระบบ</Tag> : <Tag>กำหนดเอง</Tag>}
            <Link href="/system/roles">
              <Button>กลับรายการบทบาท</Button>
            </Link>
          </Space>
        }
      />

      {search.created === "1" ? (
        <Alert type="success" showIcon message="สร้างบทบาทเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <SectionCard title="ข้อมูลบทบาท">
            <Paragraph type="secondary" style={{ marginBottom: 16 }}>
              {role.description || "ไม่มีคำอธิบาย"}
            </Paragraph>

            {hasPermission(access.permissions, "system.roles.update") ? (
              <RoleEditForm
                roleId={role.id}
                name={role.name}
                description={role.description ?? ""}
              />
            ) : null}
          </SectionCard>

          <div style={{ marginTop: 16 }}>
            <SectionCard title={`ผู้ใช้ในบทบาทนี้ (${role.users.length})`}>
              {role.users.length > 0 ? (
                <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9 }}>
                  {role.users.map((assignment) => {
                    const u = assignment.user;
                    return (
                      <li key={u.id}>
                        <Space>
                          <Link href={`/system/users/${u.id}`}>
                            {u.profile?.displayName ?? u.username ?? u.email ?? u.id}
                          </Link>
                          {u.status === "INACTIVE" ? <Tag>ปิดใช้งาน</Tag> : null}
                        </Space>
                        <br />
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          {u.username ? `@${u.username}` : u.email}
                          {" · กำหนดเมื่อ "}
                          {formatThaiDateTime(assignment.assignedAt)}
                        </Text>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <Text type="secondary">ยังไม่มีผู้ใช้ในบทบาทนี้</Text>
              )}
            </SectionCard>
          </div>
        </Col>

        <Col xs={24} xl={11}>
          <SectionCard title={`สิทธิ์ของบทบาท (${currentCodes.length})`}>
            {hasPermission(access.permissions, "system.roles.assign_permissions") ? (
              <RolePermissionsForm
                roleId={role.id}
                roleCode={role.code}
                permissions={permissions.map((permission) => ({
                  id: permission.id,
                  code: permission.code,
                  name: permission.name,
                  module: permission.module,
                  action: permission.action,
                }))}
                currentCodes={currentCodes}
              />
            ) : (
              <Space wrap>
                {role.permissions.map((entry) => (
                  <Tag key={entry.permission.id}>{entry.permission.name}</Tag>
                ))}
              </Space>
            )}
          </SectionCard>

          {!role.isSystem && hasPermission(access.permissions, "system.roles.delete") ? (
            <div style={{ marginTop: 16 }}>
              <SectionCard title="โซนอันตราย">
                <ConfirmActionForm
                  action={deleteRoleAction}
                  confirmText="ยืนยันลบบทบาทนี้? การดำเนินการนี้ไม่สามารถย้อนกลับได้"
                  fields={{ roleId: role.id }}
                  label="ลบบทบาท"
                  danger
                />
              </SectionCard>
            </div>
          ) : null}
        </Col>
      </Row>
    </>
  );
}
