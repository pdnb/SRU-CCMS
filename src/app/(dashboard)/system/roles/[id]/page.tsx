import { ActionPanel } from "@/components/common/ActionPanel";
import { ActionForm } from "@/components/common/ActionForm";
import { RecordActions } from "@/components/common/RecordActions";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Col, Row, Space, Tag } from "antd";
import { Paragraph } from "@/components/common/antd";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { getRoleDetail, listPermissions } from "@/modules/identity/role-service";
import { RoleEditForm, RolePermissionsForm } from "@/modules/identity/components/role-forms";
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
        status={role.isSystem ? <Tag color="gold">บทบาทระบบ</Tag> : <Tag>กำหนดเอง</Tag>}
        back={{ href: "/system/roles", label: "กลับรายการบทบาท" }}
        extra={
          <RecordActions
            actions={[
              {
                key: "delete",
                label: "ลบบทบาท",
                danger: true,
                kind: "dialog",
                offered: !role.isSystem && hasPermission(access.permissions, "system.roles.delete"),
                content: (
                  <ActionForm
                    action={deleteRoleAction}
                    fields={{ roleId: role.id }}
                    submitLabel="ยืนยันลบบทบาท"
                    danger
                    className={styles.form}
                  >
                    <span>ผู้ใช้จะเสียสิทธิ์ที่ได้จากบทบาทนี้ การลบย้อนกลับไม่ได้</span>
                  </ActionForm>
                ),
              },
            ]}
          />
        }
      />

      {search.created === "1" ? (
        <Alert type="success" showIcon title="สร้างบทบาทเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <div className={styles.stack}>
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
          </div>
        </Col>

        <Col xs={24} xl={9}>
          <div className={styles.stack}>
            <SectionCard
              title="ข้อมูลบทบาท"
              extra={
                hasPermission(access.permissions, "system.roles.update") ? (
                  <ActionPanel label="แก้ไขบทบาท" kind="dialog" size="small">
                    <RoleEditForm
                      roleId={role.id}
                      name={role.name}
                      description={role.description ?? ""}
                    />
                  </ActionPanel>
                ) : null
              }
            >
              <Paragraph type="secondary" style={{ marginBottom: 0 }}>
                {role.description || "ไม่มีคำอธิบาย"}
              </Paragraph>
            </SectionCard>

            <SectionCard title={`ผู้ใช้ในบทบาทนี้ (${role.users.length})`}>
              <RecordList
                emptyText="ยังไม่มีผู้ใช้ในบทบาทนี้"
                entries={role.users.map(({ user, assignedAt }) => ({
                  id: user.id,
                  title: (
                    <Space wrap size={8}>
                      <Link href={`/system/users/${user.id}`}>
                        {user.profile?.displayName ?? user.username ?? user.email ?? user.id}
                      </Link>
                      {user.status === "INACTIVE" ? <Tag>ปิดใช้งาน</Tag> : null}
                    </Space>
                  ),
                  by: user.username ? `@${user.username}` : (user.email ?? undefined),
                  at: `กำหนดเมื่อ ${formatThaiDateTime(assignedAt)}`,
                }))}
              />
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
