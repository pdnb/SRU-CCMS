import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Col, Descriptions, Progress, Row, Space, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { fiscalYearLabel } from "@/modules/system/fiscal-year";
import {
  setWorkPlanStatusAction,
  updateWorkPlanAction,
} from "@/modules/work-management/actions/planning-actions";
import { ActivityTimeline } from "@/modules/work-management/components/detail/TaskRecords";
import { withCurrent } from "@/components/common/field-utils";
import {
  StatusChangeButtons,
  WorkPlanFields,
} from "@/modules/work-management/components/planning-fields";
import { toPlanningOptions } from "@/modules/work-management/components/planning-options";
import styles from "@/components/common/records.module.css";
import { listPlanningFormOptions } from "@/modules/work-management/form-options-service";
import { PROJECT_STATUS_LABELS, WORK_PLAN_STATUS_LABELS } from "@/modules/work-management/labels";
import { requireWorkPage } from "@/modules/work-management/page-access";
import {
  OPEN_WORK_PLAN_STATUSES,
  WORK_PLAN_TRANSITIONS,
} from "@/modules/work-management/planning-rules";
import { getWorkPlanDetail } from "@/modules/work-management/work-plan-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายละเอียดแผนงาน" };

export default async function WorkPlanDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context } = await requireWorkPage("work.plans.read", "/work/plans");
  const { id } = await params;
  const { plan, projects, rollup, activity, canManage } = await loadOrNotFound(id, () =>
    getWorkPlanDetail(id, context),
  );
  const editable = canManage && OPEN_WORK_PLAN_STATUSES.includes(plan.status);
  const options = editable
    ? toPlanningOptions(await listPlanningFormOptions(context, "work.plans.manage"))
    : null;

  return (
    <>
      <PageHeader
        title={plan.name}
        description={`${plan.code} · ${plan.department.name}`}
        extra={
          <Space wrap>
            <Tag>{WORK_PLAN_STATUS_LABELS[plan.status]}</Tag>
            <LinkButton href="/work/plans" back>
              กลับรายการแผนงาน
            </LinkButton>
          </Space>
        }
      />

      {(await searchParams).created === "1" ? (
        <Alert type="success" showIcon title="สร้างแผนงานเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <div className={styles.stack}>
            <SectionCard title="ข้อมูลแผนงาน">
              <div className={styles.stack}>
                <Progress percent={rollup.progress} aria-label="ความคืบหน้ารวม" />
                <div className={styles.preWrap}>{plan.description || "ไม่มีรายละเอียด"}</div>
                <Descriptions
                  column={{ xs: 1, md: 2 }}
                  size="small"
                  items={[
                    {
                      key: "year",
                      label: "ปีงบประมาณ",
                      children: fiscalYearLabel(plan.fiscalYear.year),
                    },
                    { key: "department", label: "หน่วยงาน", children: plan.department.name },
                    {
                      key: "tasks",
                      label: "งานที่เสร็จ",
                      children: `${rollup.completed} จาก ${rollup.total}`,
                    },
                  ]}
                />
                {options ? (
                  <details className={styles.disclosure}>
                    <summary>แก้ไขแผนงาน</summary>
                    <ActionForm
                      action={updateWorkPlanAction}
                      fields={{ planId: plan.id }}
                      submitLabel="บันทึกการแก้ไข"
                      className={styles.form}
                    >
                      <WorkPlanFields
                        fiscalYears={withCurrent(options.fiscalYears, {
                          value: plan.fiscalYearId,
                          label: fiscalYearLabel(plan.fiscalYear.year),
                        })}
                        departments={withCurrent(options.departments, {
                          value: plan.departmentId,
                          label: plan.department.name,
                        })}
                        values={{
                          code: plan.code,
                          name: plan.name,
                          description: plan.description ?? "",
                          fiscalYearId: plan.fiscalYearId,
                          departmentId: plan.departmentId,
                        }}
                      />
                    </ActionForm>
                  </details>
                ) : null}
              </div>
            </SectionCard>

            <SectionCard title={`โครงการในแผน (${projects.length})`}>
              {projects.length === 0 ? (
                <span className={styles.meta}>ยังไม่มีโครงการในแผนนี้</span>
              ) : (
                <ul className={styles.items}>
                  {projects.map((project) => (
                    <li key={project.id} className={styles.item}>
                      <div className={styles.row}>
                        <Link href={`/work/projects/${project.id}`}>
                          <strong>
                            {project.code} {project.name}
                          </strong>
                        </Link>
                        <Tag>{PROJECT_STATUS_LABELS[project.status]}</Tag>
                      </div>
                      <Progress
                        percent={project.progress}
                        size="small"
                        aria-label={`ความคืบหน้าของ ${project.name}`}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          </div>
        </Col>

        <Col xs={24} xl={9}>
          <div className={styles.stack}>
            {canManage ? (
              <SectionCard title="การดำเนินการ">
                <StatusChangeButtons
                  action={setWorkPlanStatusAction}
                  idField="planId"
                  id={plan.id}
                  transitions={WORK_PLAN_TRANSITIONS[plan.status]}
                  labels={WORK_PLAN_STATUS_LABELS}
                />
              </SectionCard>
            ) : null}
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
    </>
  );
}
