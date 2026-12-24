import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Col, Row, Space, Tag } from "antd";
import { Paragraph, Title } from "@/components/common/antd";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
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
            <LinkButton href="/organization/teams" back>
              กลับรายการทีมงาน
            </LinkButton>
          </Space>
        }
      />

      {search.created === "1" ? (
        <Alert type="success" showIcon title="สร้างทีมงานเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <div className={styles.stack}>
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

            <SectionCard title={`สมาชิกปัจจุบัน (${currentMembers.length})`}>
              <RecordList
                emptyText="ยังไม่มีสมาชิกในทีมนี้"
                entries={currentMembers.map((member) => ({
                  id: member.id,
                  title: (
                    <Space wrap size={8}>
                      <Link href={`/organization/personnel/${member.personnel.id}`}>
                        {member.personnel.displayName}
                      </Link>
                      {member.role === "LEADER" ? (
                        <Tag color="gold">หัวหน้าทีม</Tag>
                      ) : (
                        <Tag>สมาชิก</Tag>
                      )}
                    </Space>
                  ),
                  at: `ตั้งแต่ ${formatThaiDate(member.startDate)}`,
                  extra: canManageMembers ? (
                    <EndTeamMemberForm
                      memberId={member.id}
                      memberName={member.personnel.displayName}
                      teamId={team.id}
                    />
                  ) : null,
                }))}
              />
              {canManageMembers ? (
                <div className={styles.section}>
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

            {canDelete ? (
              <SectionCard title="โซนอันตราย">
                <Paragraph type="secondary">ลบได้เฉพาะทีมที่ไม่มีประวัติสมาชิก</Paragraph>
                <ConfirmActionForm
                  action={deleteTeamAction}
                  confirmText="ยืนยันลบทีมงานนี้?"
                  fields={{ teamId: team.id }}
                  label="ลบทีมงาน"
                  danger
                />
              </SectionCard>
            ) : null}
          </div>
        </Col>

        <Col xs={24} xl={11}>
          <div className={styles.stack}>
            <SectionCard title={`ประวัติสมาชิก (${pastMembers.length})`}>
              <RecordList
                emptyText="ยังไม่มีประวัติสมาชิกที่สิ้นสุด"
                entries={pastMembers.map((member) => ({
                  id: member.id,
                  title: (
                    <Link href={`/organization/personnel/${member.personnel.id}`}>
                      {member.personnel.displayName}
                    </Link>
                  ),
                  by: member.role === "LEADER" ? "หัวหน้าทีม" : "สมาชิก",
                  at: `${formatThaiDate(member.startDate)} – ${formatThaiDate(member.endDate!)}`,
                }))}
              />
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
