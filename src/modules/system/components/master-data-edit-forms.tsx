"use client";

import { useActionState } from "react";
import { Input } from "antd";
import { FormFeedback } from "@/components/common/FormFeedback";
import { SubmitButton } from "@/components/common/SubmitButton";
import { initialActionState, type ActionState } from "@/modules/identity/action-state";
import styles from "./forms.module.css";

type Action = (previous: ActionState, formData: FormData) => Promise<ActionState>;

export interface MasterDataCategoryEditData {
  id: string;
  code: string;
  name: string;
  description: string;
}

export interface MasterDataItemEditData {
  id: string;
  categoryId: string;
  code: string;
  label: string;
  value: string;
  sortOrder: number;
  isActive: boolean;
}

function Field({
  id,
  label,
  ...input
}: { id: string; label: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <Input id={id} {...input} />
    </div>
  );
}

export function MasterDataCategoryEditForm({
  action,
  category,
  lockCode = false,
}: {
  action: Action;
  category: MasterDataCategoryEditData;
  /** System codes are referenced by application code and cannot change. */
  lockCode?: boolean;
}) {
  const [state, formAction] = useActionState(action, initialActionState);
  const id = `category-edit-${category.id}`;

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="categoryId" value={category.id} />
        <div className={styles.gridThree}>
          <Field
            id={`${id}-code`}
            label="รหัสหมวดหมู่"
            name="code"
            defaultValue={category.code}
            readOnly={lockCode}
            required
          />
          <Field
            id={`${id}-name`}
            label="ชื่อหมวดหมู่"
            name="name"
            defaultValue={category.name}
            required
          />
          <Field
            id={`${id}-description`}
            label="คำอธิบาย"
            name="description"
            defaultValue={category.description}
          />
        </div>
        <SubmitButton block={false}>บันทึกหมวดหมู่</SubmitButton>
      </form>
    </div>
  );
}

export function MasterDataItemEditForm({
  action,
  item,
  lockCode = false,
}: {
  action: Action;
  item: MasterDataItemEditData;
  lockCode?: boolean;
}) {
  const [state, formAction] = useActionState(action, initialActionState);
  const id = `item-edit-${item.id}`;

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="itemId" value={item.id} />
        <input type="hidden" name="categoryId" value={item.categoryId} />
        {/* Activation has its own confirmed button; editing keeps the current state. */}
        <input type="hidden" name="isActive" value={String(item.isActive)} />
        <div className={styles.gridTwo}>
          <Field
            id={`${id}-code`}
            label="รหัส"
            name="code"
            defaultValue={item.code}
            readOnly={lockCode}
            required
          />
          <Field
            id={`${id}-label`}
            label="ชื่อรายการ"
            name="label"
            defaultValue={item.label}
            required
          />
          <Field id={`${id}-value`} label="ค่า" name="value" defaultValue={item.value} />
          <Field
            id={`${id}-sort`}
            label="ลำดับ"
            name="sortOrder"
            type="number"
            min={0}
            defaultValue={item.sortOrder}
          />
        </div>
        <SubmitButton block={false}>บันทึกรายการ</SubmitButton>
      </form>
    </div>
  );
}
