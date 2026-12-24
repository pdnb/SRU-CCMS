import type { Metadata } from "next";
import Link from "next/link";
import { Space, Tag } from "antd";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import styles from "@/components/common/records.module.css";
import { requireWorkPage } from "@/modules/work-management/page-access";
import { listWorkflows } from "@/modules/work-management/workflow-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ขั้นตอนอนุมัติ" };

// A short administrator-maintained list, so it is shown in full without paging.
export default async function ApprovalWorkflowsPage() {
  await requireWorkPage("work.workflows.manage", "/work/approval-workflows");
  const workflows = await listWorkflows();

  return (
    <>
      <PageHeader
        title="ขั้นตอนอนุมัติ"
        description="กำหนดลำดับผู้ตรวจรับงาน การแก้ไขไม่กระทบงานที่ส่งตรวจไปแล้ว"
        extra={
          <LinkButton href="/work/approval-workflows/new" type="primary">
            สร้างขั้นตอนอนุมัติ
          </LinkButton>
        }
      />
      <SectionCard title={`ขั้นตอนอนุมัติทั้งหมด (${workflows.length})`}>
        {workflows.length === 0 ? (
          <span className={styles.meta}>ยังไม่มีขั้นตอนอนุมัติ</span>
        ) : (
          <ul className={styles.items}>
            {workflows.map((workflow) => (
              <li key={workflow.id} className={styles.item}>
                <div className={styles.row}>
                  <Link href={`/work/approval-workflows/${workflow.id}`}>
                    <strong>{workflow.name}</strong>
                  </Link>
                  <Space>
                    {workflow.isDefault ? <Tag color="blue">ค่าเริ่มต้น</Tag> : null}
                    {workflow.isActive ? <Tag color="green">ใช้งาน</Tag> : <Tag>ปิดใช้งาน</Tag>}
                  </Space>
                </div>
                <div className={styles.meta}>
                  {workflow.code} · ใช้กับ {workflow._count.tasks} งาน
                </div>
                <div>
                  {workflow.steps
                    .map(
                      (step) =>
                        `${step.stepOrder}. ${step.name} (${step.role?.name ?? "ผู้บังคับบัญชา"})`,
                    )
                    .join("  →  ")}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </>
  );
}
