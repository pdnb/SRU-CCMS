import { Space } from "antd";
import { ConfirmActionForm } from "@/components/common/ConfirmActionForm";
import type { ActionState } from "@/modules/identity/action-state";
import type { Option } from "@/components/common/field-utils";
import { SelectField, TextAreaField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";

function IdentityFields({
  codeHint,
  values,
}: {
  codeHint: string;
  values: { code: string; name: string; description: string };
}) {
  return (
    <>
      <div className={styles.grid}>
        <TextField
          id="record-code"
          name="code"
          label="รหัส"
          hint={codeHint}
          required
          maxLength={32}
          defaultValue={values.code}
        />
        <TextField
          id="record-name"
          name="name"
          label="ชื่อ"
          required
          maxLength={200}
          defaultValue={values.name}
        />
      </div>
      <TextAreaField
        id="record-description"
        name="description"
        label="รายละเอียด"
        maxLength={2000}
        defaultValue={values.description}
      />
    </>
  );
}

export interface PlanValues {
  code: string;
  name: string;
  description: string;
  fiscalYearId: string;
  departmentId: string;
}

export function WorkPlanFields({
  values,
  fiscalYears,
  departments,
}: {
  values: PlanValues;
  fiscalYears: Option[];
  departments: Option[];
}) {
  return (
    <>
      <IdentityFields codeHint="เช่น PLAN-2570" values={values} />
      <div className={styles.grid}>
        <SelectField
          id="plan-fiscal-year"
          name="fiscalYearId"
          label="ปีงบประมาณ"
          required
          options={fiscalYears}
          defaultValue={values.fiscalYearId}
        />
        <SelectField
          id="plan-department"
          name="departmentId"
          label="หน่วยงานเจ้าของแผน"
          required
          options={departments}
          defaultValue={values.departmentId}
        />
      </div>
    </>
  );
}

export interface ProjectValues {
  code: string;
  name: string;
  description: string;
  departmentId: string;
  workPlanId: string;
  managerPersonnelId: string;
  startDate: string;
  endDate: string;
}

export function ProjectFields({
  values,
  departments,
  plans,
  managers,
}: {
  values: ProjectValues;
  departments: Option[];
  plans: Option[];
  managers: Option[];
}) {
  return (
    <>
      <IdentityFields codeHint="เช่น PRJ-001" values={values} />
      <div className={styles.grid}>
        <SelectField
          id="project-department"
          name="departmentId"
          label="หน่วยงานเจ้าของโครงการ"
          required
          options={departments}
          defaultValue={values.departmentId}
        />
        <SelectField
          id="project-plan"
          name="workPlanId"
          label="แผนงาน"
          emptyLabel="— ไม่อยู่ในแผนงาน —"
          options={plans}
          defaultValue={values.workPlanId}
        />
        <SelectField
          id="project-manager"
          name="managerPersonnelId"
          label="ผู้จัดการโครงการ"
          emptyLabel="— ยังไม่ระบุ —"
          options={managers}
          defaultValue={values.managerPersonnelId}
        />
        <TextField
          id="project-start"
          name="startDate"
          label="วันเริ่มต้น"
          type="date"
          defaultValue={values.startDate}
        />
        <TextField
          id="project-end"
          name="endDate"
          label="วันสิ้นสุด"
          type="date"
          defaultValue={values.endDate}
        />
      </div>
    </>
  );
}

/** One confirmed button per status the record may move to. */
export function StatusChangeButtons<S extends string>({
  action,
  idField,
  id,
  transitions,
  labels,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  idField: "planId" | "projectId";
  id: string;
  transitions: readonly S[];
  labels: Readonly<Record<S, string>>;
}) {
  if (transitions.length === 0) {
    return <span className={styles.meta}>ไม่มีการเปลี่ยนสถานะเพิ่มเติม</span>;
  }

  return (
    <Space wrap align="start">
      {transitions.map((status) => (
        <ConfirmActionForm
          key={status}
          action={action}
          fields={{ [idField]: id, status }}
          confirmText={`ยืนยันเปลี่ยนสถานะเป็น “${labels[status]}”?`}
          label={`เปลี่ยนเป็น ${labels[status]}`}
          danger={status === "CANCELLED"}
        />
      ))}
    </Space>
  );
}
