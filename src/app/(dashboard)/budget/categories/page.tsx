import { activeCell } from "@/components/common/field-utils";
import { DataTable } from "@/components/common/DataTable";
import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import { ActionForm } from "@/components/common/ActionForm";
import { CheckField, TextField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { saveBudgetCategoryAction } from "@/modules/project-budget/actions/budget-actions";
import { listBudgetCategories } from "@/modules/project-budget/category-service";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "หมวดรายจ่าย" };

interface Values {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

function CategoryForm({ values }: { values?: Values }) {
  const key = values?.id ?? "new";

  return (
    <ActionForm
      action={saveBudgetCategoryAction}
      fields={values ? { categoryId: values.id } : {}}
      submitLabel={values ? "บันทึกการแก้ไข" : "เพิ่มหมวดรายจ่าย"}
      resetOnSuccess={!values}
      primary={!values}
      className={styles.form}
    >
      <div className={styles.grid}>
        <TextField
          id={`${key}-code`}
          name="code"
          label="รหัส"
          required
          maxLength={32}
          defaultValue={values?.code}
        />
        <TextField
          id={`${key}-name`}
          name="name"
          label="ชื่อหมวด"
          required
          maxLength={160}
          defaultValue={values?.name}
        />
        <TextField
          id={`${key}-sortOrder`}
          name="sortOrder"
          label="ลำดับการแสดง"
          type="number"
          min={0}
          max={9999}
          required
          defaultValue={values?.sortOrder ?? 0}
        />
        <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked={values?.isActive ?? true} />
      </div>
    </ActionForm>
  );
}

export default async function BudgetCategoriesPage() {
  await requireWorkPage("budget.categories.manage", "/budget/categories");
  const categories = await listBudgetCategories();

  return (
    <>
      <PageHeader
        title="หมวดรายจ่าย"
        description="ใช้จัดกลุ่มรายการงบประมาณ หมวดที่ปิดใช้งานยังคงอยู่ในข้อมูลเดิม"
        extra={
          <ActionPanel label="เพิ่มหมวดรายจ่าย" type="primary">
            <CategoryForm />
          </ActionPanel>
        }
      />
      <SectionCard title={`หมวดรายจ่ายทั้งหมด (${categories.length})`}>
        <DataTable
          emptyText="ยังไม่มีหมวดรายจ่าย"
          columns={[
            { key: "name", title: "หมวดรายจ่าย" },
            { key: "status", title: "สถานะ", width: 130 },
            { key: "edit", title: "จัดการ", width: 110 },
          ]}
          rows={categories.map((category) => ({
            key: category.id,
            cells: {
              name: { text: category.name, sub: category.code },
              status: activeCell(category.isActive),
              edit: {
                node: (
                  <ActionPanel label="แก้ไข" title={`แก้ไข ${category.name}`} size="small">
                    <CategoryForm values={category} />
                  </ActionPanel>
                ),
              },
            },
          }))}
        />
      </SectionCard>
    </>
  );
}
