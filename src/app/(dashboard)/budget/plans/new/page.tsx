import type { Metadata } from "next";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { createBudgetPlanAction } from "@/modules/project-budget/actions/budget-actions";
import { BudgetPlanFields } from "@/modules/project-budget/components/BudgetFields";
import { fiscalYearOptions } from "@/modules/project-budget/form-options";
import { departmentOptions } from "@/modules/service-shared/form-options";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "สร้างแผนงบประมาณ" };

export default async function NewBudgetPlanPage() {
  const { context } = await requireWorkPage("budget.plans.manage", "/budget/plans/new");
  const [years, departments] = await Promise.all([
    fiscalYearOptions(true),
    departmentOptions(context, "budget.plans.manage"),
  ]);

  return (
    <>
      <PageHeader
        title="สร้างแผนงบประมาณ"
        description="เริ่มเป็นร่างแผน เพิ่มรายการและจัดสรรได้ก่อนเปิดใช้งาน"
        extra={
          <LinkButton href="/budget/plans" back>
            กลับรายการแผน
          </LinkButton>
        }
      />
      <SectionCard>
        <ActionForm
          action={createBudgetPlanAction}
          submitLabel="สร้างแผนงบประมาณ"
          className={styles.form}
        >
          <BudgetPlanFields
            fiscalYears={years}
            departments={departments}
            values={{ fiscalYearId: years.find((year) => year.isCurrent)?.value }}
          />
        </ActionForm>
      </SectionCard>
    </>
  );
}
