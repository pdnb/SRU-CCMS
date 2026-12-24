import { MAX_APPROVAL_STEPS } from "@/modules/work-management/workflow-service";
import type { Option } from "@/components/common/field-utils";
import { CheckField, SelectField, TextAreaField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";

export interface WorkflowValues {
  code: string;
  name: string;
  description: string;
  isActive: boolean;
  isDefault: boolean;
  steps: Array<{ name: string; approverType: string; roleId: string }>;
}

const APPROVER_OPTIONS: Option[] = [
  { value: "SUPERVISOR", label: "ผู้บังคับบัญชาที่ขอบเขตครอบคลุมงาน" },
  { value: "ROLE", label: "ผู้ถือบทบาทที่กำหนด" },
];

export function WorkflowFields({ values, roles }: { values: WorkflowValues; roles: Option[] }) {
  return (
    <>
      <div className={styles.grid}>
        <TextField
          id="workflow-code"
          name="code"
          label="รหัส"
          required
          maxLength={32}
          defaultValue={values.code}
        />
        <TextField
          id="workflow-name"
          name="name"
          label="ชื่อขั้นตอนอนุมัติ"
          required
          maxLength={200}
          defaultValue={values.name}
        />
      </div>
      <TextAreaField
        id="workflow-description"
        name="description"
        label="คำอธิบาย"
        maxLength={500}
        defaultValue={values.description}
      />
      {Array.from({ length: MAX_APPROVAL_STEPS }, (_, index) => {
        const number = index + 1;
        const step = values.steps[index];

        return (
          <fieldset key={number} className={styles.fieldset}>
            <legend className={styles.label}>
              ขั้นที่ {number}
              {number === 1 ? "" : " (เว้นชื่อว่างไว้หากไม่ใช้)"}
            </legend>
            <div className={styles.grid}>
              <TextField
                id={`step-name-${number}`}
                name={`stepName_${number}`}
                label={`ชื่อขั้นที่ ${number}`}
                maxLength={160}
                required={number === 1}
                defaultValue={step?.name ?? ""}
              />
              <SelectField
                id={`step-type-${number}`}
                name={`stepType_${number}`}
                label={`ผู้อนุมัติขั้นที่ ${number}`}
                options={APPROVER_OPTIONS}
                defaultValue={step?.approverType ?? "SUPERVISOR"}
              />
              <SelectField
                id={`step-role-${number}`}
                name={`stepRole_${number}`}
                label={`บทบาทขั้นที่ ${number}`}
                hint="ใช้เมื่อเลือกผู้ถือบทบาท"
                emptyLabel="— ไม่ใช้ —"
                options={roles}
                defaultValue={step?.roleId ?? ""}
              />
            </div>
          </fieldset>
        );
      })}
      <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked={values.isActive} />
      <CheckField
        name="isDefault"
        label="ใช้เป็นค่าเริ่มต้นสำหรับงานใหม่"
        defaultChecked={values.isDefault}
      />
    </>
  );
}
