"use client";

import { ActionForm } from "@/components/common/ActionForm";
import { TextField } from "@/components/common/fields";
import type { ActionState } from "@/modules/identity/action-state";
import styles from "@/components/common/records.module.css";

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
  const id = `category-edit-${category.id}`;

  return (
    <ActionForm
      action={action}
      fields={{ categoryId: category.id }}
      submitLabel="บันทึกหมวดหมู่"
      className={styles.form}
    >
      <div className={styles.gridThree}>
        <TextField
          id={`${id}-code`}
          label="รหัสหมวดหมู่"
          name="code"
          defaultValue={category.code}
          readOnly={lockCode}
          required
        />
        <TextField
          id={`${id}-name`}
          label="ชื่อหมวดหมู่"
          name="name"
          defaultValue={category.name}
          required
        />
        <TextField
          id={`${id}-description`}
          label="คำอธิบาย"
          name="description"
          defaultValue={category.description}
        />
      </div>
    </ActionForm>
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
  const id = `item-edit-${item.id}`;

  return (
    <ActionForm
      action={action}
      fields={{
        itemId: item.id,
        categoryId: item.categoryId,
        // Activation has its own confirmed button; editing keeps the current state.
        isActive: String(item.isActive),
      }}
      submitLabel="บันทึกรายการ"
      className={styles.form}
    >
      <div className={styles.grid}>
        <TextField
          id={`${id}-code`}
          label="รหัส"
          name="code"
          defaultValue={item.code}
          readOnly={lockCode}
          required
        />
        <TextField
          id={`${id}-label`}
          label="ชื่อรายการ"
          name="label"
          defaultValue={item.label}
          required
        />
        <TextField id={`${id}-value`} label="ค่า" name="value" defaultValue={item.value} />
        <TextField
          id={`${id}-sort`}
          label="ลำดับ"
          name="sortOrder"
          type="number"
          min={0}
          defaultValue={item.sortOrder}
        />
      </div>
    </ActionForm>
  );
}
