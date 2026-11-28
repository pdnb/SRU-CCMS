import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Button, Col, Row, Space, Tag } from "antd";
import { Paragraph, Text, Title } from "@/components/common/antd";
import { PageHeader } from "@/components/common/PageHeader";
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
        extra={
          <Space>
            <Tag color={statusColors[personnel.status]}>{statusLabels[personnel.status]}</Tag>
            {personnel.user ? (
              <Tag color="blue">@{personnel.user.username}</Tag>
            ) : (
              <Tag>ยังไม่เชื่อมบัญชี</Tag>
            )}
            <Link href="/organization/personnel">
              <Button>กลับทะเบียนบุคลากร</Button>
            </Link>
          </Space>
        }
      />

      {search.created === "1" ? (
        <Alert
          type="success"
          showIcon
          message="สร้างข้อมูลบุคลากรเรียบร้อยแล้ว"
          style={{ marginBottom: 16 }}
        />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <SectionCard title="ข้อมูลบุคลากร">
            {canUpdate ? (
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
            ) : (
              <Paragraph type="secondary">
                {personnel.email ?? "ไม่มีอีเมล"} · {personnel.phone ?? "ไม่มีเบอร์โทร"}
              </Paragraph>
            )}
          </SectionCard>

          <div style={{ marginTop: 16 }}>
            <SectionCard title="การเชื่อมบัญชีผู้ใช้">
              {canLinkUser ? (
                <LinkUserForm
                  personnelId={personnel.id}
                  currentUserId={personnel.userId ?? ""}
                  users={users}
                  action={linkPersonnelUserAction}
                />
              ) : (
                <Text type="secondary">
                  {personnel.user ? `เชื่อมกับ @${personnel.user.username}` : "ยังไม่เชื่อมบัญชี"}
                </Text>
              )}
            </SectionCard>
          </div>

          {canDeactivate ? (
            <div style={{ marginTop: 16 }}>
              <SectionCard title="สถานะบุคลากร">
                <PersonnelStatusForm
                  personnelId={personnel.id}
                  currentStatus={personnel.status}
                  action={setPersonnelStatusAction}
                />
              </SectionCard>
            </div>
          ) : null}
        </Col>

        <Col xs={24} xl={11}>
          <SectionCard title="การดำรงตำแหน่งปัจจุบัน">
            {currentAssignment ? (
              <>
                <Paragraph>
                  <strong>{currentAssignment.department.name}</strong>
                  <br />
                  {currentAssignment.position?.name ?? "ไม่ระบุตำแหน่ง"}
                  <br />
                  <Text type="secondary" style={{ fontSize: 13 }}>
                    ตั้งแต่ {formatThaiDate(currentAssignment.startDate)}
                  </Text>
                </Paragraph>
              </>
            ) : (
              <Text type="secondary">ไม่มีตำแหน่งปัจจุบัน</Text>
            )}

            {canAssign && personnel.status === "ACTIVE" ? (
              <div
                style={{ marginTop: 16, borderTop: "1px solid var(--app-border)", paddingTop: 16 }}
              >
                <Title level={5}>มอบหมายใหม่ (เก็บประวัติเดิม)</Title>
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
              </div>
            ) : null}
          </SectionCard>

          <div style={{ marginTop: 16 }}>
            <SectionCard title={`ประวัติการดำรงตำแหน่ง (${personnel.assignments.length})`}>
              <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9 }}>
                {personnel.assignments.map((assignment) => (
                  <li key={assignment.id}>
                    <strong>{assignment.department.name}</strong>
                    {assignment.position ? ` · ${assignment.position.name}` : ""}
                    <br />
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {formatThaiDate(assignment.startDate)} –{" "}
                      {assignment.endDate ? formatThaiDate(assignment.endDate) : "ปัจจุบัน"}
                      {assignment.note ? ` · ${assignment.note}` : ""}
                    </Text>
                  </li>
                ))}
                {personnel.assignments.length === 0 ? (
                  <li>
                    <Text type="secondary">ยังไม่มีประวัติ</Text>
                  </li>
                ) : null}
              </ul>
            </SectionCard>
          </div>

          <div style={{ marginTop: 16 }}>
            <SectionCard title={`ประวัติทีม (${personnel.teamMemberships.length})`}>
              <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9 }}>
                {personnel.teamMemberships.map((membership) => (
                  <li key={membership.id}>
                    <Link href={`/organization/teams/${membership.team.id}`}>
                      {membership.team.name}
                    </Link>{" "}
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {membership.role === "LEADER" ? "หัวหน้าทีม" : "สมาชิก"}
                      {" · "}
                      {formatThaiDate(membership.startDate)} –{" "}
                      {membership.endDate ? formatThaiDate(membership.endDate) : "ปัจจุบัน"}
                    </Text>
                  </li>
                ))}
                {personnel.teamMemberships.length === 0 ? (
                  <li>
                    <Text type="secondary">ยังไม่มีประวัติทีม</Text>
                  </li>
                ) : null}
              </ul>
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
