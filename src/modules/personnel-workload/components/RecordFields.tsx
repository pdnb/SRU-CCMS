/** Fields of a workload record, shared by the create and edit forms. */
import type { Option } from "@/components/common/field-utils";
import { SelectField, TextAreaField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";

export interface RecordValues {
  periodId?: string;
  itemId?: string;
  activityDate?: string;
  title?: string;
  description?: string;
  quantity?: string;
}

export const itemOption = (item: {
  id: string;
  categoryName: string;
  groupName: string;
  name: string;
  unitName: string;
  scorePerUnit: string;
  minEvidenceCount: number;
}): Option => ({
  value: item.id,
  label: [
    `${item.categoryName} › ${item.groupName} › ${item.name}`,
    `(${item.scorePerUnit} ต่อ${item.unitName}`,
    `${item.minEvidenceCount > 0 ? `, หลักฐาน ${item.minEvidenceCount} ไฟล์ขึ้นไป` : ""})`,
  ].join(" "),
});

export function RecordFields({
  periods,
  items,
  today,
  values = {},
}: {
  periods: Option[];
  items: Option[];
  /** `YYYY-MM-DD`; the latest date that can be recorded. */
  today: string;
  values?: RecordValues;
}) {
  return (
    <>
      <SelectField
        id="periodId"
        name="periodId"
        label="รอบประเมิน"
        required
        options={periods}
        defaultValue={values.periodId}
      />
      <SelectField
        id="itemId"
        name="itemId"
        label="รายการภาระงาน"
        required
        options={items}
        emptyLabel="เลือกรายการภาระงาน"
        defaultValue={values.itemId}
      />
      <TextField
        id="title"
        name="title"
        label="ชื่องานที่ปฏิบัติ"
        required
        maxLength={200}
        defaultValue={values.title}
      />
      <div className={styles.grid}>
        <TextField
          id="activityDate"
          name="activityDate"
          type="date"
          label="วันที่ปฏิบัติงาน"
          required
          max={today}
          defaultValue={values.activityDate}
        />
        <TextField
          id="quantity"
          name="quantity"
          label="ปริมาณ (ตามหน่วยนับของรายการ)"
          required
          inputMode="decimal"
          defaultValue={values.quantity}
        />
      </div>
      <TextAreaField
        id="description"
        name="description"
        label="รายละเอียด"
        maxLength={2000}
        defaultValue={values.description}
      />
    </>
  );
}
