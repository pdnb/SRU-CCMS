"use client";

import { useActionState } from "react";
import { Checkbox, Input, Space, Typography } from "antd";
import { FormFeedback } from "@/components/common/FormFeedback";
import { SubmitButton } from "@/components/common/SubmitButton";
import { initialActionState, type ActionState } from "@/modules/identity/action-state";
import styles from "./forms.module.css";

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

export function DepartmentForm({
  action,
  data,
  departments,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  data?: DepartmentFormData;
  departments: DepartmentOption[];
}) {
  const [state, formAction] = useActionState(action, initialActionState);
  const parentOptions = departments.filter((department) => department.id !== data?.id);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        {data?.id ? <input type="hidden" name="departmentId" value={data.id} /> : null}

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="dept-code" className={styles.label}>
              รหัสหน่วยงาน <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input
              id="dept-code"
              name="code"
              defaultValue={data?.code}
              placeholder="เช่น DIV_IT"
              required
            />
            <span className={styles.hint}>ตัวพิมพ์ใหญ่ ตัวเลข _ หรือ -</span>
          </div>
          <div className={styles.field}>
            <label htmlFor="dept-name" className={styles.label}>
              ชื่อหน่วยงาน <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input id="dept-name" name="name" defaultValue={data?.name} required />
          </div>
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="dept-shortName" className={styles.label}>
              ชื่อย่อ
            </label>
            <Input id="dept-shortName" name="shortName" defaultValue={data?.shortName} />
          </div>
          <div className={styles.field}>
            <label htmlFor="dept-parent" className={styles.label}>
              หน่วยงานแม่
            </label>
            <select
              id="dept-parent"
              name="parentId"
              className={styles.select}
              defaultValue={data?.parentId ?? ""}
            >
              <option value="">— ไม่มี (ระดับสูงสุด) —</option>
              {parentOptions.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name} ({department.code})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.field}>
          <label htmlFor="dept-description" className={styles.label}>
            คำอธิบาย
          </label>
          <Input id="dept-description" name="description" defaultValue={data?.description} />
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="dept-sortOrder" className={styles.label}>
              ลำดับการแสดง
            </label>
            <Input
              id="dept-sortOrder"
              name="sortOrder"
              type="number"
              min={0}
              defaultValue={data?.sortOrder ?? 0}
            />
          </div>
          <div className={styles.field}>
            <span className={styles.label}>สถานะ</span>
            <Checkbox name="isActive" defaultChecked={data?.isActive ?? true}>
              เปิดใช้งาน
            </Checkbox>
          </div>
        </div>

        <SubmitButton block={false}>{data?.id ? "บันทึกการแก้ไข" : "สร้างหน่วยงาน"}</SubmitButton>
      </form>
    </div>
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

export function PositionForm({
  action,
  data,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  data?: PositionFormData;
}) {
  const [state, formAction] = useActionState(action, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        {data?.id ? <input type="hidden" name="positionId" value={data.id} /> : null}

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="pos-code" className={styles.label}>
              รหัสตำแหน่ง <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input
              id="pos-code"
              name="code"
              defaultValue={data?.code}
              placeholder="เช่น POS_HEAD"
              required
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="pos-name" className={styles.label}>
              ชื่อตำแหน่ง <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input id="pos-name" name="name" defaultValue={data?.name} required />
          </div>
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="pos-level" className={styles.label}>
              ระดับ (น้อย = สูงกว่า)
            </label>
            <Input
              id="pos-level"
              name="level"
              type="number"
              min={0}
              defaultValue={data?.level ?? 0}
            />
          </div>
          <div className={styles.field}>
            <span className={styles.label}>สถานะ</span>
            <Checkbox name="isActive" defaultChecked={data?.isActive ?? true}>
              เปิดใช้งาน
            </Checkbox>
          </div>
        </div>

        <div className={styles.field}>
          <label htmlFor="pos-description" className={styles.label}>
            คำอธิบาย
          </label>
          <Input id="pos-description" name="description" defaultValue={data?.description} />
        </div>

        <SubmitButton block={false}>{data?.id ? "บันทึกการแก้ไข" : "สร้างตำแหน่ง"}</SubmitButton>
      </form>
    </div>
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
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  data?: TeamFormData;
  departments: DepartmentOption[];
}) {
  const [state, formAction] = useActionState(action, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        {data?.id ? <input type="hidden" name="teamId" value={data.id} /> : null}

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="team-department" className={styles.label}>
              หน่วยงาน <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <select
              id="team-department"
              name="departmentId"
              className={styles.select}
              defaultValue={data?.departmentId ?? ""}
              required
            >
              <option value="">— เลือกหน่วยงาน —</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name} ({department.code})
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor="team-code" className={styles.label}>
              รหัสทีม <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input
              id="team-code"
              name="code"
              defaultValue={data?.code}
              placeholder="เช่น TEAM_NET"
              required
            />
          </div>
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="team-name" className={styles.label}>
              ชื่อทีม <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input id="team-name" name="name" defaultValue={data?.name} required />
          </div>
          <div className={styles.field}>
            <span className={styles.label}>สถานะ</span>
            <Checkbox name="isActive" defaultChecked={data?.isActive ?? true}>
              เปิดใช้งาน
            </Checkbox>
          </div>
        </div>

        <div className={styles.field}>
          <label htmlFor="team-description" className={styles.label}>
            คำอธิบาย
          </label>
          <Input id="team-description" name="description" defaultValue={data?.description} />
        </div>

        <Space>
          <SubmitButton block={false}>{data?.id ? "บันทึกการแก้ไข" : "สร้างทีมงาน"}</SubmitButton>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            เพิ่มสมาชิกได้หลังสร้างทีม
          </Typography.Text>
        </Space>
      </form>
    </div>
  );
}
