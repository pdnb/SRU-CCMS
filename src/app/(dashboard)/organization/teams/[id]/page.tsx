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
import { getTeamDetail, listTeamMemberCandidates } from "@/modules/organization/team-service";
import { listDepartmentOptions } from "@/modules/organization/department-service";
import { canManageDepartment, canManageTeamMembers } from "@/modules/organization/scope";
import { TeamForm } from "@/modules/organization/components/org-forms";
import {
  EndTeamMemberForm,
  TeamMemberForm,
} from "@/modules/organization/components/personnel-forms";
import { ConfirmActionForm } from "@/components/common/ConfirmActionForm";
import { deleteTeamAction, updateTeamAction } from "@/modules/organization/actions/team-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "รายละเอียดทีมงาน",
};

interface TeamDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function TeamDetailPage({ params, searchParams }: TeamDetailPageProps) {
  const access = await requirePagePermission("organization.teams.read", "/organization/teams");
  const scope = await resolveScopeContext(access);
  const { id } = await params;
  const search = await searchParams;

  const team = await loadOrNotFound(id, () => getTeamDetail(id, scope));

  const departments = await listDepartmentOptions(scope);
  const manageable = canManageDepartment(scope, team.departmentId);
  const canUpdate = manageable && hasPermission(access.permissions, "organization.teams.update");
  const canDelete = manageable && hasPermission(access.permissions, "organization.teams.delete");
  const canManageMembers =
    canManageTeamMembers(scope, team.departmentId, team.id) &&
    hasPermission(access.permissions, "organization.teams.manage_members");
  const personnel = canManageMembers ? await listTeamMemberCandidates(team.id, scope) : [];

  const currentMembers = team.members.filter((member) => member.endDate === null);
  const pastMembers = team.members.filter((member) => member.endDate !== null);

  return (
    <>
      <PageHeader
        title={team.name}
        description={`${team.code} · ${team.department.name}`}
        extra={
          <Space>
            {team.isActive ? <Tag color="green">ใช้งาน</Tag> : <Tag>ปิดใช้งาน</Tag>}
            <Link href="/organization/teams">
              <Button>กลับรายการทีมงาน</Button>
            </Link>
          </Space>
        }
      />

      {search.created === "1" ? (
        <Alert type="success" showIcon message="สร้างทีมงานเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <SectionCard title="ข้อมูลทีมงาน">
            {canUpdate ? (
              <TeamForm
                action={updateTeamAction}
                departments={departments}
                data={{
                  id: team.id,
                  departmentId: team.departmentId,
                  code: team.code,
                  name: team.name,
                  description: team.description ?? "",
                  isActive: team.isActive,
                }}
              />
            ) : (
              <Paragraph type="secondary">{team.description || "ไม่มีคำอธิบาย"}</Paragraph>
            )}
          </SectionCard>

          <div style={{ marginTop: 16 }}>
            <SectionCard title={`สมาชิกปัจจุบัน (${currentMembers.length})`}>
              {currentMembers.length > 0 ? (
                <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 2.2 }}>
                  {currentMembers.map((member) => (
                    <li key={member.id}>
                      <Link href={`/organization/personnel/${member.personnel.id}`}>
                        {member.personnel.displayName}
                      </Link>{" "}
                      {member.role === "LEADER" ? (
                        <Tag color="gold">หัวหน้าทีม</Tag>
                      ) : (
                        <Tag>สมาชิก</Tag>
                      )}
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {" "}
                        ตั้งแต่ {formatThaiDate(member.startDate)}
                      </Text>
                      {canManageMembers ? (
                        <div style={{ marginTop: 4 }}>
                          <EndTeamMemberForm memberId={member.id} teamId={team.id} />
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <Text type="secondary">ยังไม่มีสมาชิกในทีมนี้</Text>
              )}
              {canManageMembers ? (
                <div
                  style={{
                    marginTop: 16,
                    borderTop: "1px solid var(--app-border)",
                    paddingTop: 16,
                  }}
                >
                  <Title level={5}>เพิ่มสมาชิก</Title>
                  <TeamMemberForm
                    teamId={team.id}
                    personnel={personnel.map((person) => ({
                      id: person.id,
                      label: `${person.displayName} (${person.employeeCode})`,
                    }))}
                  />
                </div>
              ) : null}
            </SectionCard>
          </div>

          {canDelete ? (
            <div style={{ marginTop: 16 }}>
              <SectionCard title="โซนอันตราย">
                <Paragraph type="secondary" style={{ fontSize: 13 }}>
                  ลบได้เฉพาะทีมที่ไม่มีประวัติสมาชิก
                </Paragraph>
                <ConfirmActionForm
                  action={deleteTeamAction}
                  confirmText="ยืนยันลบทีมงานนี้?"
                  fields={{ teamId: team.id }}
                  label="ลบทีมงาน"
                  danger
                />
              </SectionCard>
            </div>
          ) : null}
        </Col>

        <Col xs={24} xl={11}>
          <SectionCard title={`ประวัติสมาชิก (${pastMembers.length})`}>
            {pastMembers.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9 }}>
                {pastMembers.map((member) => (
                  <li key={member.id}>
                    <Link href={`/organization/personnel/${member.personnel.id}`}>
                      {member.personnel.displayName}
                    </Link>{" "}
                    <Text type="secondary">
                      {member.role === "LEADER" ? "หัวหน้าทีม" : "สมาชิก"}
                      {" · "}
                      {formatThaiDate(member.startDate)} – {formatThaiDate(member.endDate!)}
                    </Text>
                  </li>
                ))}
              </ul>
            ) : (
              <Text type="secondary">ยังไม่มีประวัติสมาชิกที่สิ้นสุด</Text>
            )}
          </SectionCard>
        </Col>
      </Row>
    </>
  );
}
