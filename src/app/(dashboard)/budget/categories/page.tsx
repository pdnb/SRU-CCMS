import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import { Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { CheckField, TextField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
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
      />
      <div className={styles.stack}>
        <SectionCard title="เพิ่มหมวดรายจ่าย">
          <CategoryForm />
        </SectionCard>
        <SectionCard title={`หมวดรายจ่ายทั้งหมด (${categories.length})`}>
          <RecordList
            emptyText="ยังไม่มีหมวดรายจ่าย"
            entries={categories.map((category) => ({
              id: category.id,
              title: (
                <>
                  <strong>{category.name}</strong> · {category.code}{" "}
                  {category.isActive ? null : <Tag>ปิดใช้งาน</Tag>}
                </>
              ),
              extra: (
                <ActionPanel label="แก้ไข" title={`แก้ไข ${category.name}`} size="small">
                  <CategoryForm values={category} />
                </ActionPanel>
              ),
            }))}
          />
        </SectionCard>
      </div>
    </>
  );
}
