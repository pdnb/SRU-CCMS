import type { Metadata } from "next";
import { Alert } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { singleValues } from "@/lib/http/list-params";
import { can } from "@/modules/work-management/access";
import { createTaskAction } from "@/modules/work-management/actions/task-actions";
import { CheckField } from "@/components/common/fields";
import {
  toPeopleOptions,
  toTaskFieldOptions,
} from "@/modules/work-management/components/form-option-mappers";
import { AssigneeFields, TaskFields } from "@/modules/work-management/components/task-form-fields";
import styles from "@/components/common/records.module.css";
import { listTaskFormOptions } from "@/modules/work-management/form-options-service";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "สร้างงาน" };

export default async function NewTaskPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context } = await requireWorkPage("work.tasks.create", "/work/tasks/new");
  const options = await listTaskFormOptions(context);
  const fieldOptions = toTaskFieldOptions(options);
  const projectId = singleValues(await searchParams).projectId ?? "";
  const ready = fieldOptions.departments.length > 0 && fieldOptions.workflows.length > 0;

  return (
    <>
      <PageHeader
        title="สร้างงาน"
        description="กำหนดรายละเอียด ผู้รับผิดชอบ และกติกาการส่งงาน"
        extra={
          <LinkButton href="/work/tasks" back>
            กลับรายการงาน
          </LinkButton>
        }
      />

      <SectionCard title="รายละเอียดงาน">
        {ready ? (
          <ActionForm action={createTaskAction} submitLabel="สร้างงาน" className={styles.form}>
            <TaskFields
              options={fieldOptions}
              values={{
                title: "",
                description: "",
                departmentId: fieldOptions.departments[0]!.value,
                teamId: "",
                projectId,
                priority: "NORMAL",
                startDate: "",
                dueDate: "",
                minEvidenceCount: 1,
                approvalWorkflowId: fieldOptions.workflows[0]!.value,
              }}
            />
            {can(context, "work.tasks.assign") ? (
              <AssigneeFields people={toPeopleOptions(options)} />
            ) : null}
            <CheckField name="asDraft" label="บันทึกเป็นฉบับร่าง (ยังไม่ให้เริ่มดำเนินการ)" />
          </ActionForm>
        ) : (
          <Alert
            type="warning"
            showIcon
            title="ยังสร้างงานไม่ได้"
            description="ต้องมีหน่วยงานหรือทีมในขอบเขตของคุณ และมีขั้นตอนอนุมัติที่เปิดใช้งาน"
          />
        )}
      </SectionCard>
    </>
  );
}
