import { EmptyState } from "@/components/common/EmptyState";
import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert, Col, Descriptions, Row, Space, Tag } from "antd";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { isLockActive } from "@/modules/identity/auth-policy";
import { DATA_SCOPE_LABELS, hasPermission } from "@/modules/identity/permissions";
import { getUserDetail } from "@/modules/identity/user-service";
import { listRoleOptions } from "@/modules/identity/role-service";
import { displayNameOf } from "@/modules/identity/access";
import { UserEditForm } from "@/modules/identity/components/admin-forms";
import {
  AdminResetPasswordForm,
  ForceSignOutForm,
  GenerateResetLinkForm,
  RoleAssignmentForm,
  ToggleStatusForm,
  UnlockUserForm,
} from "@/modules/identity/components/user-admin-forms";
import {
  LoginHistoryTable,
  type LoginHistoryTableRow,
} from "@/modules/identity/components/LoginHistoryTable";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "รายละเอียดผู้ใช้",
};

interface UserDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function UserDetailPage({ params, searchParams }: UserDetailPageProps) {
  const access = await requirePagePermission("system.users.read", "/system/users");
  const { id } = await params;
  const search = await searchParams;

  let user;
  try {
    user = await getUserDetail(id);
  } catch {
    notFound();
  }

  const roles = await listRoleOptions();
  const isSelf = access.id === user.id;
  const displayName = displayNameOf(user);

  const loginHistoryRows: LoginHistoryTableRow[] = user.loginHistory.map((entry) => ({
    id: entry.id,
    userLabel: entry.usernameAttempted,
    provider: entry.provider,
    success: entry.success,
    failureReason: entry.failureReason,
    ipAddress: entry.ipAddress,
    createdAt: formatThaiDateTime(entry.createdAt),
  }));

  const locked = isLockActive(user.lockedUntil);

  const canUpdate = hasPermission(access.permissions, "system.users.update");
  const canResetPassword = hasPermission(access.permissions, "system.users.reset_password");

  return (
    <>
      <PageHeader
        title={displayName}
        description={user.username ? `@${user.username}` : "บัญชี Google (ไม่มีชื่อผู้ใช้ภายใน)"}
        status={
          <Space wrap size={4}>
            {user.status === "ACTIVE" ? <Tag color="green">ใช้งาน</Tag> : <Tag>ปิดใช้งาน</Tag>}
            {locked ? <Tag color="red">ถูกล็อก</Tag> : null}
          </Space>
        }
        back={{ href: "/system/users", label: "กลับรายการผู้ใช้" }}
      />

      {search.created === "1" ? (
        <Alert
          type="success"
          showIcon
          title="สร้างผู้ใช้เรียบร้อยแล้ว"
          description="กรุณาส่งรหัสผ่านชั่วคราวให้ผู้ใช้ผ่านช่องทางที่ปลอดภัย ผู้ใช้จะต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรก"
          style={{ marginBottom: 16 }}
        />
      ) : null}

      <div className={styles.stack}>
        <Row gutter={[16, 16]}>
          <Col xs={24} xl={13}>
            <div className={styles.stack}>
              <SectionCard
                title="ข้อมูลผู้ใช้งาน"
                extra={
                  canUpdate ? (
                    <ActionPanel label="แก้ไขข้อมูล" size="small">
                      <UserEditDataForm user={user} />
                    </ActionPanel>
                  ) : null
                }
              >
                <Descriptions
                  column={{ xs: 1, md: 2 }}
                  size="small"
                  items={[
                    { key: "email", label: "อีเมล", children: user.email ?? "—" },
                    {
                      key: "createdAt",
                      label: "สร้างเมื่อ",
                      children: formatThaiDateTime(user.createdAt),
                    },
                    {
                      key: "lastLogin",
                      label: "เข้าสู่ระบบล่าสุด",
                      children: user.lastLoginAt
                        ? formatThaiDateTime(user.lastLoginAt)
                        : "ยังไม่เคยเข้าสู่ระบบ",
                    },
                    {
                      key: "auth",
                      label: "บัญชีที่ผูก",
                      children:
                        user.accounts.length > 0 ? (
                          <Space wrap>
                            {user.accounts.map((account) => (
                              <Tag key={account.id} color="purple">
                                {account.provider === "google" ? "Google" : account.provider}
                              </Tag>
                            ))}
                          </Space>
                        ) : (
                          "บัญชีภายใน (Credentials)"
                        ),
                    },
                  ]}
                />
              </SectionCard>
            </div>
          </Col>

          <Col xs={24} xl={11}>
            <div className={styles.stack}>
              <SectionCard
                title="บทบาทและขอบเขตข้อมูล"
                extra={
                  hasPermission(access.permissions, "system.users.assign_roles") ? (
                    <ActionPanel label="กำหนดบทบาท" size="small">
                      <RoleAssignmentForm
                        userId={user.id}
                        roles={roles}
                        assigned={user.roles.map((assignment) => ({
                          roleId: assignment.roleId,
                          scope: assignment.scope,
                        }))}
                      />
                    </ActionPanel>
                  ) : null
                }
              >
                {user.roles.length > 0 ? (
                  <Space wrap>
                    {user.roles.map((assignment) => (
                      <Tag key={assignment.roleId} color="blue">
                        {assignment.role.name} · {DATA_SCOPE_LABELS[assignment.scope]}
                      </Tag>
                    ))}
                  </Space>
                ) : (
                  <EmptyState description="ยังไม่ได้รับบทบาท" />
                )}
              </SectionCard>
              {canUpdate || canResetPassword ? (
                <SectionCard title="จัดการบัญชี">
                  <div className={styles.stack}>
                    <Space wrap>
                      {canResetPassword ? (
                        <>
                          <ActionPanel
                            label="ตั้งรหัสผ่านใหม่"
                            title="ตั้งรหัสผ่านชั่วคราวให้ผู้ใช้"
                            kind="dialog"
                          >
                            <AdminResetPasswordForm userId={user.id} />
                          </ActionPanel>
                          <ActionPanel label="ส่งลิงก์ตั้งรหัสผ่าน" kind="dialog">
                            <GenerateResetLinkForm userId={user.id} />
                          </ActionPanel>
                        </>
                      ) : null}
                      {canUpdate ? (
                        <>
                          {locked ? <UnlockUserForm userId={user.id} /> : null}
                          <ForceSignOutForm userId={user.id} />
                          {!isSelf ? (
                            <ToggleStatusForm userId={user.id} currentStatus={user.status} />
                          ) : null}
                        </>
                      ) : null}
                    </Space>
                    {isSelf ? (
                      <span className={styles.hint}>ไม่สามารถปิดใช้งานบัญชีของตนเองได้</span>
                    ) : null}
                  </div>
                </SectionCard>
              ) : null}
            </div>
          </Col>
        </Row>

        <SectionCard title="ประวัติการเข้าสู่ระบบล่าสุด">
          <LoginHistoryTable rows={loginHistoryRows} />
        </SectionCard>
      </div>
    </>
  );
}

function UserEditDataForm({ user }: { user: Awaited<ReturnType<typeof getUserDetail>> }) {
  return (
    <UserEditForm
      data={{
        userId: user.id,
        displayName: user.profile?.displayName ?? displayNameOf(user),
        email: user.email ?? "",
        firstName: user.profile?.firstName ?? "",
        lastName: user.profile?.lastName ?? "",
        phone: user.profile?.phone ?? "",
        positionTitle: user.profile?.positionTitle ?? "",
      }}
    />
  );
}
