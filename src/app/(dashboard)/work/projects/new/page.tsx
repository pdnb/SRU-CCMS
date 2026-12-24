import type { Metadata } from "next";
import { Alert } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { singleValues } from "@/lib/http/list-params";
import { createProjectAction } from "@/modules/work-management/actions/planning-actions";
import { ProjectFields } from "@/modules/work-management/components/planning-fields";
import { toPlanningOptions } from "@/modules/work-management/components/planning-options";
import styles from "@/components/common/records.module.css";
import { listPlanningFormOptions } from "@/modules/work-management/form-options-service";
import { requireWorkPage } from "@/modules/work-management/page-access";
import { listWorkPlanOptions } from "@/modules/work-management/work-plan-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "สร้างโครงการ" };

export default async function NewProjectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context } = await requireWorkPage("work.projects.manage", "/work/projects/new");
  const [planning, plans] = await Promise.all([
    listPlanningFormOptions(context, "work.projects.manage"),
    listWorkPlanOptions(context),
  ]);
  const options = toPlanningOptions(planning);
  const workPlanId = singleValues(await searchParams).workPlanId ?? "";

  return (
    <>
      <PageHeader
        title="สร้างโครงการ"
        extra={
          <LinkButton href="/work/projects" back>
            กลับรายการโครงการ
          </LinkButton>
        }
      />
      <SectionCard title="ข้อมูลโครงการ">
        {options.departments.length > 0 ? (
          <ActionForm
            action={createProjectAction}
            submitLabel="สร้างโครงการ"
            className={styles.form}
          >
            <ProjectFields
              departments={options.departments}
              plans={plans.map((row) => ({ value: row.id, label: `${row.code} ${row.name}` }))}
              managers={options.managers}
              values={{
                code: "",
                name: "",
                description: "",
                departmentId: options.departments[0]!.value,
                workPlanId,
                managerPersonnelId: "",
                startDate: "",
                endDate: "",
              }}
            />
          </ActionForm>
        ) : (
          <Alert type="warning" showIcon title="ไม่มีหน่วยงานในขอบเขตของคุณ" />
        )}
      </SectionCard>
    </>
  );
}
