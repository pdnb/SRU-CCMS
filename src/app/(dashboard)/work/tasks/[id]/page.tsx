import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Col, Descriptions, Progress, Row, Space, Tag } from "antd";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDate, formatThaiDateTime } from "@/lib/datetime/format";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { TaskActionsPanel } from "@/modules/work-management/components/detail/TaskActionsPanel";
import {
  TaskApprovals,
  TaskAttachments,
  TaskComments,
  TaskTimeline,
} from "@/modules/work-management/components/detail/TaskRecords";
import {
  TaskAssigneeForm,
  TaskDependencies,
  TaskEditSection,
} from "@/modules/work-management/components/detail/TaskSettings";
import {
  OverdueTag,
  TaskPriorityTag,
  TaskStatusTag,
} from "@/modules/work-management/components/tags";
import styles from "@/components/common/records.module.css";
import { requireWorkPage } from "@/modules/work-management/page-access";
import { getTaskDetail } from "@/modules/work-management/task-query-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายละเอียดงาน" };

const date = (value: Date | null) => (value ? formatThaiDate(value) : "—");

export default async function TaskDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, context } = await requireWorkPage("work.tasks.read", "/work/tasks");
  const { id } = await params;
  const detail = await loadOrNotFound(id, () => getTaskDetail(id, context));
  const { task, actions } = detail;

  const info = [
    { key: "department", label: "หน่วยงาน", children: task.department.name },
    { key: "team", label: "ทีม", children: task.team?.name ?? "—" },
    {
      key: "project",
      label: "โครงการ",
      children: task.project ? (
        <Link href={`/work/projects/${task.project.id}`}>
          {task.project.code} {task.project.name}
        </Link>
      ) : (
        "—"
      ),
    },
    { key: "workflow", label: "ขั้นตอนอนุมัติ", children: task.approvalWorkflow.name },
    { key: "start", label: "วันเริ่มต้น", children: date(task.startDate) },
    { key: "due", label: "วันครบกำหนด", children: date(task.dueDate) },
    {
      key: "evidence",
      label: "หลักฐาน",
      children: `${detail.evidenceCount} ไฟล์ (ขั้นต่ำ ${task.minEvidenceCount})`,
    },
    {
      key: "creator",
      label: "ผู้สร้าง",
      children: `${detail.createdByName} · ${formatThaiDateTime(task.createdAt)}`,
    },
    ...(task.completedAt
      ? [
          {
            key: "completed",
            label: "ตรวจรับเสร็จสมบูรณ์",
            children: `${detail.completedByName} · ${formatThaiDateTime(task.completedAt)}`,
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title={task.title}
        description={task.taskNo}
        extra={
          <Space wrap>
            <TaskStatusTag status={task.status} />
            <TaskPriorityTag priority={task.priority} />
            {detail.overdue ? <OverdueTag /> : null}
            <LinkButton href="/work/tasks" back>
              กลับรายการงาน
            </LinkButton>
          </Space>
        }
      />

      {(await searchParams).created === "1" ? (
        <Alert type="success" showIcon title="สร้างงานเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <div className={styles.stack}>
            <SectionCard title="ข้อมูลงาน">
              <div className={styles.stack}>
                <Progress percent={task.progress} aria-label="ความคืบหน้าของงาน" />
                <div className={styles.preWrap}>{task.description || "ไม่มีรายละเอียด"}</div>
                <Descriptions column={{ xs: 1, md: 2 }} size="small" items={info} />
                {actions.canEdit ? <TaskEditSection detail={detail} context={context} /> : null}
              </div>
            </SectionCard>

            <SectionCard title="การดำเนินการ">
              <TaskActionsPanel detail={detail} />
            </SectionCard>

            <SectionCard title={`ไฟล์แนบและหลักฐาน (${detail.attachments.length})`}>
              <TaskAttachments detail={detail} viewerId={access.id} />
            </SectionCard>

            <SectionCard title="ประวัติการตรวจและอนุมัติ">
              <TaskApprovals detail={detail} />
            </SectionCard>

            <SectionCard title={`ความคิดเห็น (${detail.comments.length})`}>
              <TaskComments detail={detail} />
            </SectionCard>
          </div>
        </Col>

        <Col xs={24} xl={9}>
          <div className={styles.stack}>
            <SectionCard title="ผู้รับผิดชอบ">
              <div className={styles.stack}>
                {detail.assignees.length === 0 ? (
                  <span className={styles.meta}>ยังไม่มอบหมาย</span>
                ) : (
                  <ul className={styles.items}>
                    {detail.assignees.map((row) => (
                      <li key={row.id} className={styles.row}>
                        <span>
                          {row.personnel.displayName}
                          {row.personnel.userId ? null : (
                            <span className={styles.meta}> (ยังไม่มีบัญชีผู้ใช้)</span>
                          )}
                        </span>
                        {row.isPrimary ? <Tag color="gold">ผู้รับผิดชอบหลัก</Tag> : null}
                      </li>
                    ))}
                  </ul>
                )}
                {actions.canAssign ? <TaskAssigneeForm detail={detail} context={context} /> : null}
              </div>
            </SectionCard>

            <SectionCard title="งานที่ต้องทำก่อน">
              <TaskDependencies detail={detail} context={context} />
            </SectionCard>

            <SectionCard title="ไทม์ไลน์และประวัติงาน">
              <TaskTimeline detail={detail} />
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
