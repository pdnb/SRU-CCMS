"use client";

import { ActionForm } from "@/components/common/ActionForm";
import { CheckField, TextField } from "@/components/common/fields";
import { createFiscalYearAction } from "@/modules/system/actions/fiscal-year-actions";
import {
  createCategoryAction,
  createItemAction,
} from "@/modules/system/actions/master-data-actions";
import styles from "@/components/common/records.module.css";

export function FiscalYearCreateForm() {
  return (
    <ActionForm
      action={createFiscalYearAction}
      submitLabel="เพิ่มปีงบประมาณ"
      className={styles.form}
      resetOnSuccess
    >
      <div className={styles.grid}>
        <TextField
          id="fy-year"
          name="year"
          label="ปีงบประมาณ พ.ศ."
          hint="ช่วงวันที่กำหนดอัตโนมัติ: 1 ตุลาคมของปีก่อนหน้า ถึง 30 กันยายนของปีที่ระบุ"
          type="number"
          min={2400}
          max={2700}
          required
        />
        <TextField id="fy-note" name="note" label="หมายเหตุ" />
      </div>
      <CheckField name="isCurrent" label="กำหนดเป็นปีงบประมาณปัจจุบัน" />
    </ActionForm>
  );
}

export function MasterDataCategoryForm() {
  return (
    <ActionForm
      action={createCategoryAction}
      submitLabel="เพิ่มหมวดหมู่"
      className={styles.form}
      resetOnSuccess
    >
      <div className={styles.gridThree}>
        <TextField
          id="md-code"
          name="code"
          label="รหัสหมวดหมู่"
          placeholder="เช่น PROJECT_TYPE"
          required
        />
        <TextField id="md-name" name="name" label="ชื่อหมวดหมู่" required />
        <TextField id="md-description" name="description" label="คำอธิบาย" />
      </div>
    </ActionForm>
  );
}

export function MasterDataItemForm({ categoryId }: { categoryId: string }) {
  return (
    <ActionForm
      action={createItemAction}
      fields={{ categoryId }}
      submitLabel="เพิ่มรายการ"
      className={styles.form}
      resetOnSuccess
    >
      <div className={styles.gridThree}>
        <TextField id={`item-code-${categoryId}`} name="code" label="รหัส" required />
        <TextField id={`item-label-${categoryId}`} name="label" label="ชื่อรายการ" required />
        <TextField
          id={`item-sort-${categoryId}`}
          name="sortOrder"
          label="ลำดับ"
          type="number"
          min={0}
          defaultValue={0}
        />
      </div>
      <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked />
    </ActionForm>
  );
}
