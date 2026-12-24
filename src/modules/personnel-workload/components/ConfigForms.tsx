/** Create and edit forms for the workload hierarchy and evaluation periods. */
import { ActionForm } from "@/components/common/ActionForm";
import { toDateInput, type Option } from "@/components/common/field-utils";
import { CheckField, SelectField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";
import {
  saveWorkloadCategoryAction,
  saveWorkloadGroupAction,
  saveWorkloadItemAction,
  saveWorkloadPeriodAction,
} from "@/modules/personnel-workload/actions/config-actions";

interface LevelValues {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

/** Code, name, order and availability, common to all three levels. */
function LevelFields({ prefix, values }: { prefix: string; values?: LevelValues }) {
  return (
    <>
      <TextField
        id={`${prefix}-code`}
        name="code"
        label="รหัส"
        required
        maxLength={32}
        defaultValue={values?.code}
        hint="ตัวอักษรอังกฤษ ตัวเลข _ หรือ -"
      />
      <TextField
        id={`${prefix}-name`}
        name="name"
        label="ชื่อ"
        required
        maxLength={200}
        defaultValue={values?.name}
      />
      <TextField
        id={`${prefix}-sortOrder`}
        name="sortOrder"
        label="ลำดับการแสดง"
        type="number"
        min={0}
        max={9999}
        required
        defaultValue={values?.sortOrder ?? 0}
      />
      <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked={values?.isActive ?? true} />
    </>
  );
}

const shared = (values: { id: string } | undefined, label: string) => ({
  fields: values ? { id: values.id } : ({} as Record<string, string>),
  submitLabel: values ? "บันทึกการแก้ไข" : label,
  resetOnSuccess: !values,
  primary: !values,
  className: styles.form,
});

export function CategoryForm({ values }: { values?: LevelValues }) {
  return (
    <ActionForm action={saveWorkloadCategoryAction} {...shared(values, "เพิ่มด้านภาระงาน")}>
      <div className={styles.grid}>
        <LevelFields prefix={values?.id ?? "new-category"} values={values} />
      </div>
    </ActionForm>
  );
}

export function GroupForm({ categoryId, values }: { categoryId: string; values?: LevelValues }) {
  const form = shared(values, "เพิ่มกลุ่มภาระงาน");

  return (
    <ActionForm action={saveWorkloadGroupAction} {...form} fields={{ ...form.fields, categoryId }}>
      <div className={styles.grid}>
        <LevelFields prefix={values?.id ?? `new-group-${categoryId}`} values={values} />
      </div>
    </ActionForm>
  );
}

export function ItemForm({
  groupId,
  values,
}: {
  groupId: string;
  values?: LevelValues & {
    description: string | null;
    unitName: string;
    scorePerUnit: string;
    minEvidenceCount: number;
  };
}) {
  const form = shared(values, "เพิ่มรายการภาระงาน");
  const prefix = values?.id ?? `new-item-${groupId}`;

  return (
    <ActionForm action={saveWorkloadItemAction} {...form} fields={{ ...form.fields, groupId }}>
      <div className={styles.grid}>
        <LevelFields prefix={prefix} values={values} />
        <TextField
          id={`${prefix}-unitName`}
          name="unitName"
          label="หน่วยนับ"
          required
          maxLength={64}
          defaultValue={values?.unitName}
        />
        <TextField
          id={`${prefix}-scorePerUnit`}
          name="scorePerUnit"
          label="ค่าภาระงานต่อหน่วย"
          required
          inputMode="decimal"
          defaultValue={values?.scorePerUnit}
        />
        <TextField
          id={`${prefix}-minEvidenceCount`}
          name="minEvidenceCount"
          label="หลักฐานขั้นต่ำ (ไฟล์)"
          type="number"
          min={0}
          max={10}
          required
          defaultValue={values?.minEvidenceCount ?? 0}
        />
        <TextField
          id={`${prefix}-description`}
          name="description"
          label="คำอธิบายเกณฑ์"
          maxLength={1000}
          defaultValue={values?.description ?? ""}
        />
      </div>
    </ActionForm>
  );
}

export function PeriodForm({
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
  const prefix = values?.id ?? "new-period";

  return (
    <ActionForm action={saveWorkloadPeriodAction} {...shared(values, "เพิ่มรอบประเมิน")}>
      <div className={styles.grid}>
        <TextField
          id={`${prefix}-code`}
          name="code"
          label="รหัสรอบ"
          required
          maxLength={32}
          defaultValue={values?.code}
        />
        <TextField
          id={`${prefix}-name`}
          name="name"
          label="ชื่อรอบ"
          required
          maxLength={200}
          defaultValue={values?.name}
        />
        <SelectField
          id={`${prefix}-fiscalYearId`}
          name="fiscalYearId"
          label="ปีงบประมาณ"
          required
          options={fiscalYears}
          defaultValue={values?.fiscalYearId}
        />
        <TextField
          id={`${prefix}-startDate`}
          name="startDate"
          type="date"
          label="วันเริ่มต้น"
          required
          defaultValue={toDateInput(values?.startDate)}
        />
        <TextField
          id={`${prefix}-endDate`}
          name="endDate"
          type="date"
          label="วันสิ้นสุด"
          required
          defaultValue={toDateInput(values?.endDate)}
        />
      </div>
    </ActionForm>
  );
}
