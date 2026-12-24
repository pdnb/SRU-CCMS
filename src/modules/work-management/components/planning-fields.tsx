import { ActionForm } from "@/components/common/ActionForm";
import type { RecordAction } from "@/components/common/RecordActions";
import type { ServerAction } from "@/components/common/useAction";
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

/**
 * Status changes a record may go through. Setting it to work is a step of its
 * course; closing, pausing or reopening it is an occasional decision.
 */
export function statusActions<S extends string>({
  action,
  fields,
  offered,
  transitions,
  labels,
}: {
  action: ServerAction;
  fields: Record<string, string>;
  offered: boolean;
  transitions: readonly S[];
  labels: Readonly<Record<S, string>>;
}): RecordAction[] {
  return transitions.map((status) => {
    const label = `เปลี่ยนเป็น${labels[status]}`;

    return {
      key: `status-${status}`,
      label,
      offered,
      step: status === "ACTIVE" && transitions.includes("CANCELLED" as S),
      danger: status === "CANCELLED",
      kind: "dialog",
      content: (
        <ActionForm
          action={action}
          fields={{ ...fields, status }}
          submitLabel="ยืนยันเปลี่ยนสถานะ"
          danger={status === "CANCELLED"}
          className={styles.form}
        >
          <span>
            สถานะจะเปลี่ยนเป็น <strong>{labels[status]}</strong>
          </span>
        </ActionForm>
      ),
    };
  });
}
