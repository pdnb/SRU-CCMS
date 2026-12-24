/** Form fields shared by the budget pages. */
import { toOptions, type Option } from "@/components/common/field-utils";
import { SelectField, TextAreaField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";
import { FUNDING_SOURCE_LABELS } from "@/modules/project-budget/labels";

export interface BudgetPlanValues {
  code?: string;
  name?: string;
  fiscalYearId?: string;
  departmentId?: string;
  fundingSource?: string;
  fundingSourceName?: string;
  totalAmount?: string;
  note?: string;
}

export function BudgetPlanFields({
  fiscalYears,
  departments,
  values = {},
}: {
  fiscalYears: Option[];
  departments: Option[];
  values?: BudgetPlanValues;
}) {
  return (
    <div className={styles.grid}>
      <TextField
        id="code"
        name="code"
        label="รหัสแผน"
        required
        maxLength={32}
        defaultValue={values.code}
        hint="ตัวอักษรอังกฤษ ตัวเลข _ หรือ -"
      />
      <TextField
        id="name"
        name="name"
        label="ชื่อแผน"
        required
        maxLength={200}
        defaultValue={values.name}
      />
      <SelectField
        id="fiscalYearId"
        name="fiscalYearId"
        label="ปีงบประมาณ"
        required
        options={fiscalYears}
        defaultValue={values.fiscalYearId}
      />
      <SelectField
        id="departmentId"
        name="departmentId"
        label="หน่วยงาน"
        required
        options={departments}
        emptyLabel="เลือกหน่วยงาน"
        defaultValue={values.departmentId}
      />
      <SelectField
        id="fundingSource"
        name="fundingSource"
        label="แหล่งเงิน"
        required
        options={toOptions(FUNDING_SOURCE_LABELS)}
        defaultValue={values.fundingSource ?? "GOVERNMENT"}
      />
      <TextField
        id="fundingSourceName"
        name="fundingSourceName"
        label="ชื่อแหล่งเงินอื่น"
        maxLength={160}
        defaultValue={values.fundingSourceName}
        hint="จำเป็นเมื่อเลือกแหล่งเงินอื่น"
      />
      <TextField
        id="totalAmount"
        name="totalAmount"
        label="วงเงินรวม (บาท)"
        required
        inputMode="decimal"
        defaultValue={values.totalAmount}
      />
      <TextAreaField
        id="note"
        name="note"
        label="หมายเหตุ"
        maxLength={2000}
        defaultValue={values.note}
      />
    </div>
  );
}

export function BudgetItemFields({
  idPrefix,
  categories,
  projects,
  values = {},
}: {
  idPrefix: string;
  categories: Option[];
  projects: Option[];
  values?: { name?: string; categoryId?: string; projectId?: string };
}) {
  return (
    <>
      <TextField
        id={`${idPrefix}-name`}
        name="name"
        label="ชื่อรายการ"
        required
        maxLength={200}
        defaultValue={values.name}
      />
      <SelectField
        id={`${idPrefix}-categoryId`}
        name="categoryId"
        label="หมวดรายจ่าย"
        required
        options={categories}
        emptyLabel="เลือกหมวดรายจ่าย"
        defaultValue={values.categoryId}
      />
      <SelectField
        id={`${idPrefix}-projectId`}
        name="projectId"
        label="โครงการ"
        options={projects}
        emptyLabel="ไม่ผูกโครงการ"
        defaultValue={values.projectId}
      />
    </>
  );
}
