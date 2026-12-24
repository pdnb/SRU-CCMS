import type { Metadata } from "next";
import { Alert } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { updateWorkflowAction } from "@/modules/work-management/actions/workflow-actions";
import styles from "@/components/common/records.module.css";
import { WorkflowFields } from "@/modules/work-management/components/workflow-fields";
import { requireWorkPage } from "@/modules/work-management/page-access";
import { getWorkflow, listApproverRoles } from "@/modules/work-management/workflow-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "แก้ไขขั้นตอนอนุมัติ" };

export default async function ApprovalWorkflowDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireWorkPage("work.workflows.manage", "/work/approval-workflows");
  const { id } = await params;
  const workflow = await loadOrNotFound(id, () => getWorkflow(id));
  const roles = await listApproverRoles();

  return (
    <>
      <PageHeader
        title={workflow.name}
        description={workflow.code}
        extra={
          <LinkButton href="/work/approval-workflows" back>
            กลับรายการ
          </LinkButton>
        }
      />
      {(await searchParams).created === "1" ? (
        <Alert
          type="success"
          showIcon
          title="สร้างขั้นตอนอนุมัติเรียบร้อยแล้ว"
          style={{ marginBottom: 16 }}
        />
      ) : null}
      <SectionCard title="แก้ไขขั้นตอนอนุมัติ">
        <ActionForm
          action={updateWorkflowAction}
          fields={{ workflowId: workflow.id }}
          submitLabel="บันทึกการแก้ไข"
          className={styles.form}
        >
          <WorkflowFields
            roles={roles.map((role) => ({ value: role.id, label: role.name }))}
            values={{
              code: workflow.code,
              name: workflow.name,
              description: workflow.description ?? "",
              isActive: workflow.isActive,
              isDefault: workflow.isDefault,
              steps: workflow.steps.map((step) => ({
                name: step.name,
                approverType: step.approverType,
                roleId: step.roleId ?? "",
              })),
            }}
          />
        </ActionForm>
      </SectionCard>
    </>
  );
}
