/** Create and edit forms for KPI settings. */
import { ActionForm } from "@/components/common/ActionForm";
import { toDateInput, toOptions, type Option } from "@/components/common/field-utils";
import { CheckField, SelectField, TextAreaField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";
import type { KpiDataSource, KpiDirection } from "@/generated/prisma/enums";
import {
  saveKpiCategoryAction,
  saveKpiDefinitionAction,
  saveKpiPeriodAction,
} from "@/modules/kpi/actions/kpi-actions";
import { DATA_SOURCE_LABELS, DIRECTION_LABELS } from "@/modules/kpi/labels";

const shared = (values: { id: string } | undefined, label: string) => ({
  fields: values ? { id: values.id } : ({} as Record<string, string>),
  submitLabel: values ? "บันทึกการแก้ไข" : label,
  resetOnSuccess: !values,
  primary: !values,
  className: styles.form,
});

const CODE_HINT = "ตัวอักษรอังกฤษ ตัวเลข _ หรือ -";

export function KpiCategoryForm({
  values,
}: {
  values?: { id: string; code: string; name: string; sortOrder: number; isActive: boolean };
}) {
  const prefix = `kpi-category-${values?.id ?? "new"}`;
  return (
    <ActionForm action={saveKpiCategoryAction} {...shared(values, "เพิ่มหมวด")}>
      <div className={styles.grid}>
        <TextField
          id={`${prefix}-code`}
          name="code"
          label="รหัส"
          required
          maxLength={32}
          hint={CODE_HINT}
          defaultValue={values?.code}
        />
        <TextField
          id={`${prefix}-name`}
          name="name"
          label="ชื่อหมวด"
          required
          maxLength={160}
          defaultValue={values?.name}
        />
        <TextField
          id={`${prefix}-order`}
          name="sortOrder"
          label="ลำดับการแสดง"
          type="number"
          min={0}
          max={9999}
          required
          defaultValue={values?.sortOrder ?? 0}
        />
      </div>
      <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked={values?.isActive ?? true} />
    </ActionForm>
  );
}

export function KpiDefinitionForm({
  categories,
  values,
}: {
  categories: Option[];
  values?: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    categoryId: string;
    unitName: string;
    direction: KpiDirection;
    dataSource: KpiDataSource;
    isActive: boolean;
  };
}) {
  const prefix = `kpi-definition-${values?.id ?? "new"}`;
  return (
    <ActionForm action={saveKpiDefinitionAction} {...shared(values, "เพิ่มตัวชี้วัด")}>
      <div className={styles.grid}>
        <TextField
          id={`${prefix}-code`}
          name="code"
          label="รหัส"
          required
          maxLength={32}
          hint={CODE_HINT}
          defaultValue={values?.code}
        />
        <TextField
          id={`${prefix}-name`}
          name="name"
          label="ชื่อตัวชี้วัด"
          required
          maxLength={200}
          defaultValue={values?.name}
        />
        <SelectField
          id={`${prefix}-category`}
          name="categoryId"
          label="หมวด"
          required
          options={categories}
          defaultValue={values?.categoryId}
        />
        <TextField
          id={`${prefix}-unit`}
          name="unitName"
          label="หน่วยนับ"
          required
          maxLength={40}
          defaultValue={values?.unitName}
        />
        <SelectField
          id={`${prefix}-direction`}
          name="direction"
          label="ทิศทาง"
          required
          options={toOptions(DIRECTION_LABELS)}
          defaultValue={values?.direction}
        />
        <SelectField
          id={`${prefix}-source`}
          name="dataSource"
          label="แหล่งข้อมูล"
          required
          hint="ร้อยละและจำนวนจากระบบจะคำนวณเอง"
          options={toOptions(DATA_SOURCE_LABELS)}
          defaultValue={values?.dataSource ?? "MANUAL"}
        />
      </div>
      <TextAreaField
        id={`${prefix}-description`}
        name="description"
        label="คำอธิบาย/วิธีวัด"
        maxLength={2000}
        defaultValue={values?.description ?? ""}
      />
      <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked={values?.isActive ?? true} />
    </ActionForm>
  );
}

export function KpiPeriodForm({
  fiscalYears,
  values,
}: {
  fiscalYears: Option[];
  values?: {
    id: string;
    code: string;
    name: string;
    fiscalYearId: string;
    startDate: Date;
    endDate: Date;
  };
}) {
  const prefix = `kpi-period-${values?.id ?? "new"}`;
  return (
    <ActionForm action={saveKpiPeriodAction} {...shared(values, "เพิ่มรอบรายงาน")}>
      <div className={styles.grid}>
        <TextField
          id={`${prefix}-code`}
          name="code"
          label="รหัส"
          required
          maxLength={32}
          hint={CODE_HINT}
          defaultValue={values?.code}
        />
        <TextField
          id={`${prefix}-name`}
          name="name"
          label="ชื่อรอบ"
          required
          maxLength={160}
          defaultValue={values?.name}
        />
        <SelectField
          id={`${prefix}-year`}
          name="fiscalYearId"
          label="ปีงบประมาณ"
          required
          options={fiscalYears}
          defaultValue={values?.fiscalYearId}
        />
        <TextField
          id={`${prefix}-start`}
          name="startDate"
          label="วันเริ่ม"
          type="date"
          required
          defaultValue={toDateInput(values?.startDate)}
        />
        <TextField
          id={`${prefix}-end`}
          name="endDate"
          label="วันสิ้นสุด"
          type="date"
          required
          defaultValue={toDateInput(values?.endDate)}
        />
      </div>
    </ActionForm>
  );
}
