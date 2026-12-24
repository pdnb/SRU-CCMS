import { ActionForm } from "@/components/common/ActionForm";
import { RecordActions } from "@/components/common/RecordActions";
import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Col, Row, Space, Tag, Descriptions } from "antd";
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
        status={team.isActive ? <Tag color="green">ใช้งาน</Tag> : <Tag>ปิดใช้งาน</Tag>}
        back={{ href: "/organization/teams", label: "กลับรายการทีมงาน" }}
        extra={
          <RecordActions
            actions={[
              {
                key: "delete",
                label: "ลบทีมงาน",
                danger: true,
                kind: "dialog",
                offered: canDelete,
                content: (
                  <ActionForm
                    action={deleteTeamAction}
                    fields={{ teamId: team.id }}
                    submitLabel="ยืนยันลบทีมงาน"
                    danger
                    className={styles.form}
                  >
                    <span>ลบได้เฉพาะทีมที่ไม่มีประวัติสมาชิก การลบย้อนกลับไม่ได้</span>
                  </ActionForm>
                ),
              },
            ]}
          />
        }
      />

      {search.created === "1" ? (
        <Alert type="success" showIcon title="สร้างทีมงานเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <div className={styles.stack}>
            <SectionCard
              title="ข้อมูลทีมงาน"
              extra={
                canUpdate ? (
                  <ActionPanel label="แก้ไขทีมงาน" size="small">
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
                  </ActionPanel>
                ) : null
              }
            >
              <Descriptions
                column={{ xs: 1, md: 2 }}
                size="small"
                items={[
                  { key: "code", label: "รหัส", children: team.code },
                  { key: "dep", label: "หน่วยงาน", children: team.department.name },
                  { key: "desc", label: "คำอธิบาย", children: team.description ?? "—" },
                ]}
              />
            </SectionCard>

            <SectionCard
              title={`สมาชิกปัจจุบัน (${currentMembers.length})`}
              extra={
                canManageMembers ? (
                  <ActionPanel label="เพิ่มสมาชิก" title="เพิ่มสมาชิกในทีม" size="small">
                    <TeamMemberForm
                      teamId={team.id}
                      personnel={personnel.map((person) => ({
                        id: person.id,
                        label: `${person.displayName} (${person.employeeCode})`,
                      }))}
                    />
                  </ActionPanel>
                ) : null
              }
            >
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
                    <ActionPanel
                      label="ถอดออกจากทีม"
                      title={`ถอด ${member.personnel.displayName} ออกจากทีม`}
                      kind="dialog"
                      size="small"
                      danger
                    >
                      <EndTeamMemberForm
                        memberId={member.id}
                        memberName={member.personnel.displayName}
                        teamId={team.id}
                      />
                    </ActionPanel>
                  ) : null,
                }))}
              />
            </SectionCard>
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
