import { DataTable } from "@/components/common/DataTable";
import type { Metadata } from "next";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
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
        <DataTable
          emptyText="ยังไม่มีขั้นตอนอนุมัติ"
          columns={[
            { key: "name", title: "ขั้นตอนอนุมัติ", width: 260 },
            { key: "steps", title: "ลำดับผู้ตรวจ" },
            { key: "tasks", title: "ใช้กับ", width: 110, align: "right" },
            { key: "status", title: "สถานะ", width: 190 },
          ]}
          rows={workflows.map((workflow) => ({
            key: workflow.id,
            cells: {
              name: {
                text: workflow.name,
                href: `/work/approval-workflows/${workflow.id}`,
                sub: workflow.code,
              },
              steps: workflow.steps
                .map(
                  (step) => `${step.stepOrder}. ${step.name} (${step.role?.name ?? "ผู้บังคับบัญชา"})`,
                )
                .join("  →  "),
              tasks: `${workflow._count.tasks} งาน`,
              status: {
                tags: [
                  ...(workflow.isDefault ? [{ label: "ค่าเริ่มต้น", color: "blue" }] : []),
                  workflow.isActive ? { label: "ใช้งาน", color: "green" } : { label: "ปิดใช้งาน" },
                ],
              },
            },
          }))}
        />
      </SectionCard>
    </>
  );
}
