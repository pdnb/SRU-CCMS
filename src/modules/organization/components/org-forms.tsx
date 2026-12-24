"use client";

import { ActionForm } from "@/components/common/ActionForm";
import { CheckField, SelectField, TextField } from "@/components/common/fields";
import type { ActionState } from "@/modules/identity/action-state";
import styles from "@/components/common/records.module.css";

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

export interface DepartmentOption {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
}

export interface DepartmentFormData {
  id?: string;
  code: string;
  name: string;
  shortName: string;
  description: string;
  parentId: string;
  sortOrder: number;
  isActive: boolean;
}

const departmentOptions = (departments: DepartmentOption[]) =>
  departments.map((row) => ({ value: row.id, label: `${row.name} (${row.code})` }));

export function DepartmentForm({
  action,
  data,
  departments,
}: {
  action: Action;
  data?: DepartmentFormData;
  departments: DepartmentOption[];
}) {
  return (
    <ActionForm
      action={action}
      fields={data?.id ? { departmentId: data.id } : undefined}
      submitLabel={data?.id ? "บันทึกการแก้ไข" : "สร้างหน่วยงาน"}
      className={styles.form}
    >
      <div className={styles.grid}>
        <TextField
          id="dept-code"
          name="code"
          label="รหัสหน่วยงาน"
          hint="ตัวพิมพ์ใหญ่ ตัวเลข _ หรือ -"
          placeholder="เช่น DIV_IT"
          defaultValue={data?.code}
          required
        />
        <TextField
          id="dept-name"
          name="name"
          label="ชื่อหน่วยงาน"
          defaultValue={data?.name}
          required
        />
        <TextField
          id="dept-shortName"
          name="shortName"
          label="ชื่อย่อ"
          defaultValue={data?.shortName}
        />
        <SelectField
          id="dept-parent"
          name="parentId"
          label="หน่วยงานแม่"
          emptyLabel="— ไม่มี (ระดับสูงสุด) —"
          options={departmentOptions(departments.filter((row) => row.id !== data?.id))}
          defaultValue={data?.parentId ?? ""}
        />
        <TextField
          id="dept-description"
          name="description"
          label="คำอธิบาย"
          defaultValue={data?.description}
        />
        <TextField
          id="dept-sortOrder"
          name="sortOrder"
          label="ลำดับการแสดง"
          type="number"
          min={0}
          defaultValue={data?.sortOrder ?? 0}
        />
      </div>
      <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked={data?.isActive ?? true} />
    </ActionForm>
  );
}

export interface PositionFormData {
  id?: string;
  code: string;
  name: string;
  level: number;
  description: string;
  isActive: boolean;
}

export function PositionForm({ action, data }: { action: Action; data?: PositionFormData }) {
  return (
    <ActionForm
      action={action}
      fields={data?.id ? { positionId: data.id } : undefined}
      submitLabel={data?.id ? "บันทึกการแก้ไข" : "สร้างตำแหน่ง"}
      className={styles.form}
    >
      <div className={styles.grid}>
        <TextField
          id="pos-code"
          name="code"
          label="รหัสตำแหน่ง"
          placeholder="เช่น POS_HEAD"
          defaultValue={data?.code}
          required
        />
        <TextField id="pos-name" name="name" label="ชื่อตำแหน่ง" defaultValue={data?.name} required />
        <TextField
          id="pos-level"
          name="level"
          label="ระดับ (น้อย = สูงกว่า)"
          type="number"
          min={0}
          defaultValue={data?.level ?? 0}
        />
        <TextField
          id="pos-description"
          name="description"
          label="คำอธิบาย"
          defaultValue={data?.description}
        />
      </div>
      <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked={data?.isActive ?? true} />
    </ActionForm>
  );
}

export interface TeamFormData {
  id?: string;
  departmentId: string;
  code: string;
  name: string;
  description: string;
  isActive: boolean;
}

export function TeamForm({
  action,
  data,
  departments,
}: {
  action: Action;
  data?: TeamFormData;
  departments: DepartmentOption[];
}) {
  return (
    <ActionForm
      action={action}
      fields={data?.id ? { teamId: data.id } : undefined}
      submitLabel={data?.id ? "บันทึกการแก้ไข" : "สร้างทีมงาน"}
      className={styles.form}
    >
      <div className={styles.grid}>
        <SelectField
          id="team-department"
          name="departmentId"
          label="หน่วยงาน"
          emptyLabel="— เลือกหน่วยงาน —"
          options={departmentOptions(departments)}
          defaultValue={data?.departmentId ?? ""}
          required
        />
        <TextField
          id="team-code"
          name="code"
          label="รหัสทีม"
          placeholder="เช่น TEAM_NET"
          defaultValue={data?.code}
          required
        />
        <TextField id="team-name" name="name" label="ชื่อทีม" defaultValue={data?.name} required />
        <TextField
          id="team-description"
          name="description"
          label="คำอธิบาย"
          defaultValue={data?.description}
        />
      </div>
      <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked={data?.isActive ?? true} />
      {data?.id ? null : <span className={styles.hint}>เพิ่มสมาชิกได้หลังสร้างทีม</span>}
    </ActionForm>
  );
}
