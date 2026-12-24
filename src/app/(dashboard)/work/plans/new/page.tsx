import type { Metadata } from "next";
import { Alert } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { createWorkPlanAction } from "@/modules/work-management/actions/planning-actions";
import { WorkPlanFields } from "@/modules/work-management/components/planning-fields";
import { toPlanningOptions } from "@/modules/work-management/components/planning-options";
import styles from "@/components/common/records.module.css";
import { listPlanningFormOptions } from "@/modules/work-management/form-options-service";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "สร้างแผนงาน" };

export default async function NewWorkPlanPage() {
  const { context } = await requireWorkPage("work.plans.manage", "/work/plans/new");
  const options = toPlanningOptions(await listPlanningFormOptions(context, "work.plans.manage"));
  const ready = options.departments.length > 0 && options.fiscalYears.length > 0;

  return (
    <>
      <PageHeader
        title="สร้างแผนงาน"
        extra={
          <LinkButton href="/work/plans" back>
            กลับรายการแผนงาน
          </LinkButton>
        }
      />
      <SectionCard title="ข้อมูลแผนงาน">
        {ready ? (
          <ActionForm
            action={createWorkPlanAction}
            submitLabel="สร้างแผนงาน"
            className={styles.form}
          >
            <WorkPlanFields
              fiscalYears={options.fiscalYears}
              departments={options.departments}
              values={{
                code: "",
                name: "",
                description: "",
                fiscalYearId: options.currentFiscalYearId,
                departmentId: options.departments[0]!.value,
              }}
            />
          </ActionForm>
        ) : (
          <Alert
            type="warning"
            showIcon
            title="ยังสร้างแผนงานไม่ได้"
            description="ต้องมีปีงบประมาณที่ยังเปิดอยู่ และหน่วยงานในขอบเขตของคุณ"
          />
        )}
      </SectionCard>
    </>
  );
}
