import { TASK_PRIORITY_LABELS } from "@/modules/work-management/labels";
import {
  CheckField,
  SelectField,
  TextAreaField,
  TextField,
  toOptions,
  type Option,
} from "@/components/common/fields";
import styles from "@/components/common/records.module.css";

export interface TaskFieldValues {
  title: string;
  description: string;
  departmentId: string;
  teamId: string;
  projectId: string;
  priority: string;
  startDate: string;
  dueDate: string;
  minEvidenceCount: number;
  approvalWorkflowId: string;
}

export interface TaskFieldOptions {
  departments: Option[];
  teams: Option[];
  projects: Option[];
  workflows: Option[];
}

export function TaskFields({
  values,
  options,
}: {
  values: TaskFieldValues;
  options: TaskFieldOptions;
}) {
  return (
    <>
      <TextField
        id="task-title"
        name="title"
        label="ชื่องาน"
        required
        maxLength={200}
        defaultValue={values.title}
      />
      <TextAreaField
        id="task-description"
        name="description"
        label="รายละเอียด"
        maxLength={5000}
        defaultValue={values.description}
      />
      <div className={styles.grid}>
        <SelectField
          id="task-department"
          name="departmentId"
          label="หน่วยงานรับผิดชอบ"
          required
          options={options.departments}
          defaultValue={values.departmentId}
        />
        <SelectField
          id="task-team"
          name="teamId"
          label="ทีม"
          hint="ต้องเป็นทีมในหน่วยงานที่เลือก"
          emptyLabel="— ไม่ระบุทีม —"
          options={options.teams}
          defaultValue={values.teamId}
        />
        <SelectField
          id="task-project"
          name="projectId"
          label="โครงการ"
          emptyLabel="— ไม่อยู่ในโครงการ —"
          options={options.projects}
          defaultValue={values.projectId}
        />
        <SelectField
          id="task-priority"
          name="priority"
          label="ลำดับความสำคัญ"
          required
          options={toOptions(TASK_PRIORITY_LABELS)}
          defaultValue={values.priority}
        />
        <TextField
          id="task-start"
          name="startDate"
          label="วันเริ่มต้น"
          type="date"
          defaultValue={values.startDate}
        />
        <TextField
          id="task-due"
          name="dueDate"
          label="วันครบกำหนด"
          type="date"
          defaultValue={values.dueDate}
        />
        <TextField
          id="task-evidence"
          name="minEvidenceCount"
          label="จำนวนหลักฐานขั้นต่ำก่อนส่งงาน"
          hint="0 = ไม่บังคับแนบหลักฐาน"
          type="number"
          min={0}
          max={20}
          required
          defaultValue={values.minEvidenceCount}
        />
        <SelectField
          id="task-workflow"
          name="approvalWorkflowId"
          label="ขั้นตอนอนุมัติ"
          required
          options={options.workflows}
          defaultValue={values.approvalWorkflowId}
        />
      </div>
    </>
  );
}

export function AssigneeFields({
  people,
  primaryId = "",
  assigneeIds = [],
}: {
  people: Array<{ value: string; label: string }>;
  primaryId?: string;
  assigneeIds?: string[];
}) {
  return (
    <>
      <SelectField
        id="task-primary"
        name="primaryId"
        label="ผู้รับผิดชอบหลัก"
        hint="เป็นผู้ส่งงานให้ตรวจ"
        emptyLabel="— ยังไม่มอบหมาย —"
        options={people}
        defaultValue={primaryId}
      />
      <fieldset className={styles.fieldset}>
        <legend className={styles.label}>ผู้รับผิดชอบร่วม</legend>
        {people.length === 0 ? (
          <span className={styles.hint}>ไม่มีบุคลากรในขอบเขตการมอบหมายของคุณ</span>
        ) : (
          <div className={styles.checkList}>
            {people.map((person) => (
              <CheckField
                key={person.value}
                name="assigneeIds"
                value={person.value}
                label={person.label}
                defaultChecked={person.value !== primaryId && assigneeIds.includes(person.value)}
              />
            ))}
          </div>
        )}
      </fieldset>
    </>
  );
}
