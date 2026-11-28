import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { createWorkflowAction } from "@/modules/work-management/actions/workflow-actions";
import styles from "@/components/common/records.module.css";
import { WorkflowFields } from "@/modules/work-management/components/workflow-fields";
import { requireWorkPage } from "@/modules/work-management/page-access";
import { listApproverRoles } from "@/modules/work-management/workflow-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "สร้างขั้นตอนอนุมัติ" };

export default async function NewApprovalWorkflowPage() {
  await requireWorkPage("work.workflows.manage", "/work/approval-workflows/new");
  const roles = await listApproverRoles();

  return (
    <>
      <PageHeader
        title="สร้างขั้นตอนอนุมัติ"
        extra={
          <Link href="/work/approval-workflows">
            <Button>กลับรายการ</Button>
          </Link>
        }
      />
      <SectionCard title="ข้อมูลขั้นตอนอนุมัติ">
        <ActionForm
          action={createWorkflowAction}
          submitLabel="สร้างขั้นตอนอนุมัติ"
          className={styles.form}
        >
          <WorkflowFields
            roles={roles.map((role) => ({ value: role.id, label: role.name }))}
            values={{
              code: "",
              name: "",
              description: "",
              isActive: true,
              isDefault: false,
              steps: [],
            }}
          />
        </ActionForm>
      </SectionCard>
    </>
  );
}
