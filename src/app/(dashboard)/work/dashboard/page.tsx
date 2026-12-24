import type { Metadata } from "next";
import Link from "next/link";
import { Card, Col, Progress, Row, Statistic } from "antd";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDate, formatThaiDateTime } from "@/lib/datetime/format";
import { toOptions } from "@/components/common/field-utils";
import { toTaskTableRows } from "@/modules/work-management/components/table-rows";
import { TaskPriorityTag, TaskStatusTag } from "@/modules/work-management/components/tags";
import { TaskTable } from "@/modules/work-management/components/work-tables";
import styles from "@/components/common/records.module.css";
import { getTaskDashboard } from "@/modules/work-management/dashboard-service";
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from "@/modules/work-management/labels";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "แดชบอร์ดงาน" };

export default async function WorkDashboardPage() {
  const { context } = await requireWorkPage("work.tasks.read", "/work/dashboard");
  const data = await getTaskDashboard(context);
  const open = Object.values(data.openByPriority).reduce((sum, count) => sum + count, 0);

  const cards = [
    { title: "งานทั้งหมด", value: data.total, href: "/work/tasks" },
    { title: "งานของฉันที่ยังไม่เสร็จ", value: data.myOpenCount, href: "/work/tasks?view=mine" },
    { title: "เกินกำหนด", value: data.overdueCount, href: "/work/tasks?overdue=1" },
    {
      title: "ครบกำหนดใน 7 วัน",
      value: data.dueSoonCount,
      href: "/work/tasks?sort=dueDate&order=asc",
    },
    { title: "รอฉันตรวจ", value: data.reviewQueue.length, href: "#review-queue" },
  ];

  return (
    <>
      <PageHeader
        title="แดชบอร์ดงาน"
        description="สรุปจากงานที่คุณมีสิทธิ์มองเห็น ณ ขณะนี้"
        extra={<LinkButton href="/work/tasks">รายการงานทั้งหมด</LinkButton>}
      />

      <Row gutter={[16, 16]}>
        {cards.map((card) => (
          <Col key={card.title} xs={12} md={8} xl={{ flex: "1 1 0" }}>
            <Link href={card.href}>
              <Card variant="outlined" size="small">
                <Statistic title={card.title} value={card.value} />
              </Card>
            </Link>
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} lg={12}>
          <SectionCard title="สถานะงาน">
            <ul className={styles.items}>
              {toOptions(TASK_STATUS_LABELS).map((option) => {
                const status = option.value as keyof typeof data.byStatus;
                return (
                  <li key={status} className={styles.row}>
                    <Link href={`/work/tasks?status=${status}`}>
                      <TaskStatusTag status={status} />
                    </Link>
                    <strong>{data.byStatus[status]}</strong>
                  </li>
                );
              })}
            </ul>
          </SectionCard>
        </Col>
        <Col xs={24} lg={12}>
          <div className={styles.stack}>
            <SectionCard title={`ความสำคัญของงานที่ยังเปิดอยู่ (${open})`}>
              <ul className={styles.items}>
                {toOptions(TASK_PRIORITY_LABELS).map((option) => {
                  const priority = option.value as keyof typeof data.openByPriority;
                  return (
                    <li key={priority} className={styles.row}>
                      <TaskPriorityTag priority={priority} />
                      <strong>{data.openByPriority[priority]}</strong>
                    </li>
                  );
                })}
              </ul>
            </SectionCard>
            <SectionCard title="ความคืบหน้าเฉลี่ยของงานที่ยังเปิดอยู่">
              <Progress percent={data.averageOpenProgress} aria-label="ความคืบหน้าเฉลี่ย" />
            </SectionCard>
          </div>
        </Col>
      </Row>

      <div className={styles.stack} style={{ marginTop: 16 }}>
        <div id="review-queue">
          <SectionCard title={`รอฉันตรวจ (${data.reviewQueue.length})`}>
            {data.reviewQueue.length === 0 ? (
              <span className={styles.meta}>ไม่มีงานที่รอการตรวจจากคุณ</span>
            ) : (
              <ul className={styles.items}>
                {data.reviewQueue.map((row) => (
                  <li key={row.id} className={`${styles.item} ${styles.row}`}>
                    <span>
                      <Link href={`/work/tasks/${row.id}`}>
                        <strong>{row.title}</strong>
                      </Link>
                      <div className={styles.meta}>
                        {row.taskNo} · ขั้น {row.stepName} · ส่งเมื่อ{" "}
                        {formatThaiDateTime(row.submittedAt)}
                        {row.dueDate ? ` · กำหนดส่ง ${formatThaiDate(row.dueDate)}` : ""}
                      </div>
                    </span>
                    <TaskStatusTag status={row.status} />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
        <SectionCard title={`งานเกินกำหนด (${data.overdueCount})`}>
          <TaskTable rows={toTaskTableRows(data.overdueTasks)} emptyText="ไม่มีงานเกินกำหนด" />
        </SectionCard>
        <SectionCard title={`งานของฉัน (${data.myOpenCount})`}>
          <TaskTable rows={toTaskTableRows(data.myTasks)} emptyText="ไม่มีงานที่คุณรับผิดชอบ" />
        </SectionCard>
        <SectionCard title="ความเคลื่อนไหวล่าสุด">
          {data.recentActivity.length === 0 ? (
            <span className={styles.meta}>ยังไม่มีความเคลื่อนไหว</span>
          ) : (
            <ul className={styles.items}>
              {data.recentActivity.map((row) => (
                <li key={row.id} className={styles.item}>
                  <Link href={`/work/tasks/${row.taskId}`}>
                    {row.taskNo} {row.title}
                  </Link>{" "}
                  → <TaskStatusTag status={row.toStatus} />
                  <div className={styles.meta}>
                    {row.actorName} · {formatThaiDateTime(row.at)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </>
  );
}
