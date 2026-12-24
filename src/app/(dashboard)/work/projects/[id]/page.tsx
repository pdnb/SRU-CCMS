import { RecordActions } from "@/components/common/RecordActions";
import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Col, Descriptions, Progress, Row, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDate } from "@/lib/datetime/format";
import { ProjectPlanningSections } from "@/modules/project-budget/components/ProjectPlanningSections";
import { getProjectPlanning } from "@/modules/project-budget/project-planning-service";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { can } from "@/modules/work-management/access";
import {
  setProjectStatusAction,
  updateProjectAction,
} from "@/modules/work-management/actions/planning-actions";
import { ActivityTimeline } from "@/modules/work-management/components/detail/TaskRecords";
import { toDateInput, withCurrent } from "@/components/common/field-utils";
import { ProjectFields, statusActions } from "@/modules/work-management/components/planning-fields";
import { toPlanningOptions } from "@/modules/work-management/components/planning-options";
import { toTaskTableRows } from "@/modules/work-management/components/table-rows";
import { TaskTable } from "@/modules/work-management/components/work-tables";
import styles from "@/components/common/records.module.css";
import { listPlanningFormOptions } from "@/modules/work-management/form-options-service";
import { PROJECT_STATUS_LABELS } from "@/modules/work-management/labels";
import { requireWorkPage } from "@/modules/work-management/page-access";
import {
  OPEN_PROJECT_STATUSES,
  PROJECT_TRANSITIONS,
} from "@/modules/work-management/planning-rules";
import { getProjectDetail } from "@/modules/work-management/project-service";
import { listWorkPlanOptions } from "@/modules/work-management/work-plan-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายละเอียดโครงการ" };

const date = (value: Date | null) => (value ? formatThaiDate(value) : "—");

export default async function ProjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context } = await requireWorkPage("work.projects.read", "/work/projects");
  const { id } = await params;
  const { project, rollup, tasks, activity, canManage } = await loadOrNotFound(id, () =>
    getProjectDetail(id, context),
  );
  const planning = await getProjectPlanning(id, context);
  const open = OPEN_PROJECT_STATUSES.includes(project.status);
  const editing =
    canManage && open
      ? await Promise.all([
          listPlanningFormOptions(context, "work.projects.manage"),
          listWorkPlanOptions(context),
        ])
      : null;
  const options = editing ? toPlanningOptions(editing[0]) : null;

  return (
    <>
      <PageHeader
        title={project.name}
        description={`${project.code} · ${project.department.name}`}
        status={<Tag>{PROJECT_STATUS_LABELS[project.status]}</Tag>}
        back={{ href: "/work/projects", label: "กลับรายการโครงการ" }}
        extra={
          <>
            {open && can(context, "work.tasks.create") ? (
              <LinkButton
                href={`/work/tasks/new?projectId=${project.id}`}
                type={project.status === "ACTIVE" ? "primary" : "default"}
              >
                เพิ่มงานในโครงการ
              </LinkButton>
            ) : null}
            <RecordActions
              actions={statusActions({
                action: setProjectStatusAction,
                fields: { projectId: project.id },
                offered: canManage,
                transitions: PROJECT_TRANSITIONS[project.status],
                labels: PROJECT_STATUS_LABELS,
              })}
            />
          </>
        }
      />

      {(await searchParams).created === "1" ? (
        <Alert type="success" showIcon title="สร้างโครงการเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <SectionCard
            title="ข้อมูลโครงการ"
            extra={
              options && editing ? (
                <ActionPanel label="แก้ไข" title="แก้ไขโครงการ" size="small">
                  <ActionForm
                    action={updateProjectAction}
                    fields={{ projectId: project.id }}
                    submitLabel="บันทึกการแก้ไข"
                    className={styles.form}
                  >
                    <ProjectFields
                      departments={withCurrent(options.departments, {
                        value: project.departmentId,
                        label: project.department.name,
                      })}
                      plans={withCurrent(
                        editing[1].map((row) => ({
                          value: row.id,
                          label: `${row.code} ${row.name}`,
                        })),
                        project.workPlan
                          ? { value: project.workPlan.id, label: project.workPlan.name }
                          : null,
                      )}
                      managers={withCurrent(
                        options.managers,
                        project.managerPersonnelId && project.manager
                          ? {
                              value: project.managerPersonnelId,
                              label: project.manager.displayName,
                            }
                          : null,
                      )}
                      values={{
                        code: project.code,
                        name: project.name,
                        description: project.description ?? "",
                        departmentId: project.departmentId,
                        workPlanId: project.workPlanId ?? "",
                        managerPersonnelId: project.managerPersonnelId ?? "",
                        startDate: toDateInput(project.startDate),
                        endDate: toDateInput(project.endDate),
                      }}
                    />
                  </ActionForm>
                </ActionPanel>
              ) : null
            }
          >
            <div className={styles.stack}>
              <Progress percent={rollup.progress} aria-label="ความคืบหน้าโครงการ" />
              <div className={styles.preWrap}>{project.description || "ไม่มีรายละเอียด"}</div>
              <Descriptions
                column={{ xs: 1, md: 2 }}
                size="small"
                items={[
                  {
                    key: "plan",
                    label: "แผนงาน",
                    children: project.workPlan ? (
                      <Link href={`/work/plans/${project.workPlan.id}`}>
                        {project.workPlan.code} {project.workPlan.name}
                      </Link>
                    ) : (
                      "—"
                    ),
                  },
                  {
                    key: "manager",
                    label: "ผู้จัดการโครงการ",
                    children: project.manager?.displayName ?? "—",
                  },
                  { key: "start", label: "วันเริ่มต้น", children: date(project.startDate) },
                  { key: "end", label: "วันสิ้นสุด", children: date(project.endDate) },
                  {
                    key: "tasks",
                    label: "งานที่เสร็จ",
                    children: `${rollup.completed} จาก ${rollup.total}`,
                  },
                ]}
              />
            </div>
          </SectionCard>
        </Col>

        <Col xs={24} xl={9}>
          <div className={styles.stack}>
            <SectionCard title="ประวัติการเปลี่ยนแปลง">
              <ActivityTimeline
                entries={activity.map((entry) => ({
                  id: entry.id,
                  color: "blue",
                  title: entry.label,
                  note: null,
                  actorName: entry.actorName,
                  at: entry.at,
                }))}
              />
            </SectionCard>
          </div>
        </Col>
      </Row>

      <ProjectPlanningSections projectId={project.id} planning={planning} />

      <div style={{ marginTop: 16 }}>
        <SectionCard title={`งานในโครงการที่คุณมีสิทธิ์ดู (${tasks.length})`}>
          <TaskTable rows={toTaskTableRows(tasks)} emptyText="ยังไม่มีงานในโครงการ" />
        </SectionCard>
      </div>
    </>
  );
}
