"use client";

import { useActionState } from "react";
import { Checkbox, Input } from "antd";
import { FormFeedback } from "@/components/common/FormFeedback";
import { SubmitButton } from "@/components/common/SubmitButton";
import { initialActionState } from "@/modules/identity/action-state";
import { createFiscalYearAction } from "@/modules/system/actions/fiscal-year-actions";
import {
  createCategoryAction,
  createItemAction,
} from "@/modules/system/actions/master-data-actions";
import styles from "./forms.module.css";

export function FiscalYearCreateForm() {
  const [state, formAction] = useActionState(createFiscalYearAction, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="fy-year" className={styles.label}>
            ปีงบประมาณ พ.ศ.
          </label>
          <Input id="fy-year" name="year" type="number" min={2400} max={2700} required />
          <span className={styles.hint}>
            ช่วงวันที่กำหนดอัตโนมัติ: 1 ตุลาคมของปีก่อนหน้า ถึง 30 กันยายนของปีที่ระบุ
          </span>
        </div>
        <div className={styles.field}>
          <label htmlFor="fy-note" className={styles.label}>
            หมายเหตุ
          </label>
          <Input id="fy-note" name="note" />
        </div>
        <Checkbox name="isCurrent">กำหนดเป็นปีงบประมาณปัจจุบัน</Checkbox>
        <SubmitButton block={false}>เพิ่มปีงบประมาณ</SubmitButton>
      </form>
    </div>
  );
}

export function MasterDataCategoryForm() {
  const [state, formAction] = useActionState(createCategoryAction, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="md-code" className={styles.label}>
              รหัสหมวดหมู่
            </label>
            <Input id="md-code" name="code" placeholder="เช่น PROJECT_TYPE" required />
          </div>
          <div className={styles.field}>
            <label htmlFor="md-name" className={styles.label}>
              ชื่อหมวดหมู่
            </label>
            <Input id="md-name" name="name" required />
          </div>
        </div>
        <div className={styles.field}>
          <label htmlFor="md-description" className={styles.label}>
            คำอธิบาย
          </label>
          <Input id="md-description" name="description" />
        </div>
        <SubmitButton block={false}>เพิ่มหมวดหมู่</SubmitButton>
      </form>
    </div>
  );
}

export function MasterDataItemForm({ categoryId }: { categoryId: string }) {
  const [state, formAction] = useActionState(createItemAction, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="categoryId" value={categoryId} />
        <div className={styles.gridThree}>
          <div className={styles.field}>
            <label htmlFor={`item-code-${categoryId}`} className={styles.label}>
              รหัส
            </label>
            <Input id={`item-code-${categoryId}`} name="code" required />
          </div>
          <div className={styles.field}>
            <label htmlFor={`item-label-${categoryId}`} className={styles.label}>
              ชื่อรายการ
            </label>
            <Input id={`item-label-${categoryId}`} name="label" required />
          </div>
          <div className={styles.field}>
            <label htmlFor={`item-sort-${categoryId}`} className={styles.label}>
              ลำดับ
            </label>
            <Input
              id={`item-sort-${categoryId}`}
              name="sortOrder"
              type="number"
              min={0}
              defaultValue={0}
            />
          </div>
        </div>
        <Checkbox name="isActive" defaultChecked>
          เปิดใช้งาน
        </Checkbox>
        <SubmitButton block={false}>เพิ่มรายการ</SubmitButton>
      </form>
    </div>
  );
}
