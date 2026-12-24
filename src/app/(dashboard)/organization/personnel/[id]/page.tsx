import { EmptyState } from "@/components/common/EmptyState";
import { RecordActions } from "@/components/common/RecordActions";
import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Col, Row, Space, Tag, Descriptions } from "antd";
import { Paragraph, Text } from "@/components/common/antd";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDate } from "@/lib/datetime/format";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import { getPersonnelDetail, listLinkableUsers } from "@/modules/organization/personnel-service";
import { listDepartmentOptions } from "@/modules/organization/department-service";
import { listPositionOptions } from "@/modules/organization/position-service";
import { canManagePersonnelRecords } from "@/modules/organization/scope";
import {
  LinkUserForm,
  PersonnelAssignForm,
  PersonnelEditForm,
  PersonnelStatusForm,
} from "@/modules/organization/components/personnel-forms";
import {
  assignPersonnelAction,
  linkPersonnelUserAction,
  setPersonnelStatusAction,
  updatePersonnelAction,
} from "@/modules/organization/actions/personnel-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "รายละเอียดบุคลากร",
};

const statusLabels = {
  ACTIVE: "ปฏิบัติงาน",
  INACTIVE: "ระงับ",
  RETIRED: "พ้นสภาพ",
} as const;

const statusColors = {
  ACTIVE: "green",
  INACTIVE: "orange",
  RETIRED: "default",
} as const;

interface PersonnelDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function toDateInput(date: Date | null): string {
  return date ? date.toISOString().slice(0, 10) : "";
}

export default async function PersonnelDetailPage({
  params,
  searchParams,
}: PersonnelDetailPageProps) {
  const access = await requirePagePermission(
    "organization.personnel.read",
    "/organization/personnel",
  );
  const scope = await resolveScopeContext(access);
  const { id } = await params;
  const search = await searchParams;

  const personnel = await loadOrNotFound(id, () => getPersonnelDetail(id, scope));

  const manageable = canManagePersonnelRecords(scope);
  const canUpdate =
    manageable && hasPermission(access.permissions, "organization.personnel.update");
  const canAssign =
    manageable && hasPermission(access.permissions, "organization.personnel.assign");
  const canDeactivate =
    manageable && hasPermission(access.permissions, "organization.personnel.deactivate");
  // Mapping login accounts changes data scope, so it needs organization-wide scope.
  const canLinkUser = canUpdate && scope.scope === "ALL";

  const [departments, positions, users] = await Promise.all([
    listDepartmentOptions(scope),
    listPositionOptions(),
    canLinkUser ? listLinkableUsers(personnel.userId) : Promise.resolve([]),
  ]);

  const currentAssignment =
    personnel.assignments.find((assignment) => assignment.endDate === null) ?? null;

  return (
    <>
      <PageHeader
        title={personnel.displayName}
        description={`${personnel.employeeCode}${
          currentAssignment ? ` · ${currentAssignment.department.name}` : ""
        }`}
        status={
          <Space wrap size={4}>
            <Tag color={statusColors[personnel.status]}>{statusLabels[personnel.status]}</Tag>
            {personnel.user ? (
              <Tag color="blue">@{personnel.user.username}</Tag>
            ) : (
              <Tag>ยังไม่เชื่อมบัญชี</Tag>
            )}
          </Space>
        }
        back={{ href: "/organization/personnel", label: "กลับทะเบียนบุคลากร" }}
        extra={
          <RecordActions
            actions={[
              {
                key: "status",
                label: "เปลี่ยนสถานะบุคลากร",
                kind: "dialog",
                offered: canDeactivate,
                content: (
                  <PersonnelStatusForm
                    personnelId={personnel.id}
                    currentStatus={personnel.status}
                    action={setPersonnelStatusAction}
                  />
                ),
              },
              {
                key: "link",
                label: "เชื่อมบัญชีผู้ใช้",
                kind: "dialog",
                offered: canLinkUser,
                content: (
                  <LinkUserForm
                    personnelId={personnel.id}
                    currentUserId={personnel.userId ?? ""}
                    users={users}
                    action={linkPersonnelUserAction}
                  />
                ),
              },
            ]}
          />
        }
      />

      {search.created === "1" ? (
        <Alert
          type="success"
          showIcon
          title="สร้างข้อมูลบุคลากรเรียบร้อยแล้ว"
          style={{ marginBottom: 16 }}
        />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <div className={styles.stack}>
            <SectionCard
              title="ข้อมูลบุคลากร"
              extra={
                canUpdate ? (
                  <ActionPanel label="แก้ไขข้อมูล" size="small">
                    <PersonnelEditForm
                      action={updatePersonnelAction}
                      data={{
                        id: personnel.id,
                        employeeCode: personnel.employeeCode,
                        firstName: personnel.firstName,
                        lastName: personnel.lastName,
                        displayName: personnel.displayName,
                        email: personnel.email ?? "",
                        phone: personnel.phone ?? "",
                        hiredAt: toDateInput(personnel.hiredAt),
                        status: personnel.status,
                        departmentId: currentAssignment?.departmentId ?? "",
                        positionId: currentAssignment?.positionId ?? "",
                        userId: personnel.userId ?? "",
                      }}
                    />
                  </ActionPanel>
                ) : null
              }
            >
              <Descriptions
                column={{ xs: 1, md: 2 }}
                size="small"
                items={[
                  { key: "code", label: "รหัสบุคลากร", children: personnel.employeeCode },
                  {
                    key: "name",
                    label: "ชื่อ-นามสกุล",
                    children: `${personnel.firstName} ${personnel.lastName}`,
                  },
                  { key: "email", label: "อีเมล", children: personnel.email ?? "—" },
                  { key: "phone", label: "โทรศัพท์", children: personnel.phone ?? "—" },
                  {
                    key: "hired",
                    label: "วันที่เริ่มงาน",
                    children: personnel.hiredAt ? formatThaiDate(personnel.hiredAt) : "—",
                  },
                  {
                    key: "user",
                    label: "บัญชีผู้ใช้",
                    children: personnel.user ? `@${personnel.user.username}` : "ยังไม่เชื่อมบัญชี",
                  },
                ]}
              />
            </SectionCard>
          </div>
        </Col>

        <Col xs={24} xl={11}>
          <div className={styles.stack}>
            <SectionCard
              title="การดำรงตำแหน่งปัจจุบัน"
              extra={
                canAssign && personnel.status === "ACTIVE" ? (
                  <ActionPanel
                    label="มอบหมายใหม่"
                    title="มอบหมายตำแหน่งใหม่ (เก็บประวัติเดิม)"
                    size="small"
                  >
                    <PersonnelAssignForm
                      personnelId={personnel.id}
                      departments={departments.map((department) => ({
                        id: department.id,
                        label: `${department.name} (${department.code})`,
                      }))}
                      positions={positions.map((position) => ({
                        id: position.id,
                        label: `${position.name} (${position.code})`,
                      }))}
                      action={assignPersonnelAction}
                    />
                  </ActionPanel>
                ) : null
              }
            >
              {currentAssignment ? (
                <>
                  <Paragraph>
                    <strong>{currentAssignment.department.name}</strong>
                    <br />
                    {currentAssignment.position?.name ?? "ไม่ระบุตำแหน่ง"}
                    <br />
                    <Text type="secondary">ตั้งแต่ {formatThaiDate(currentAssignment.startDate)}</Text>
                  </Paragraph>
                </>
              ) : (
                <EmptyState description="ไม่มีตำแหน่งปัจจุบัน" />
              )}
            </SectionCard>

            <SectionCard title={`ประวัติการดำรงตำแหน่ง (${personnel.assignments.length})`}>
              <RecordList
                variant="timeline"
                emptyText="ยังไม่มีประวัติ"
                entries={personnel.assignments.map((assignment) => ({
                  id: assignment.id,
                  title: (
                    <>
                      <strong>{assignment.department.name}</strong>
                      {assignment.position ? ` · ${assignment.position.name}` : ""}
                    </>
                  ),
                  at: `${formatThaiDate(assignment.startDate)} – ${
                    assignment.endDate ? formatThaiDate(assignment.endDate) : "ปัจจุบัน"
                  }`,
                  body: assignment.note,
                }))}
              />
            </SectionCard>

            <SectionCard title={`ประวัติทีม (${personnel.teamMemberships.length})`}>
              <RecordList
                variant="timeline"
                emptyText="ยังไม่มีประวัติทีม"
                entries={personnel.teamMemberships.map((membership) => ({
                  id: membership.id,
                  title: (
                    <Link href={`/organization/teams/${membership.team.id}`}>
                      {membership.team.name}
                    </Link>
                  ),
                  by: membership.role === "LEADER" ? "หัวหน้าทีม" : "สมาชิก",
                  at: `${formatThaiDate(membership.startDate)} – ${
                    membership.endDate ? formatThaiDate(membership.endDate) : "ปัจจุบัน"
                  }`,
                }))}
              />
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
