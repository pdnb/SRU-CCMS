/** Manager-only forms: details, assignees and predecessors. */
import { ActionPanel } from "@/components/common/ActionPanel";
import Link from "next/link";
import { ActionForm } from "@/components/common/ActionForm";
import { ConfirmActionForm } from "@/components/common/ConfirmActionForm";
import type { WorkContext } from "@/modules/work-management/access";
import {
  addDependencyAction,
  removeDependencyAction,
  setAssigneesAction,
  updateTaskAction,
} from "@/modules/work-management/actions/task-actions";
import {
  listDependencyCandidates,
  listTaskFormOptions,
} from "@/modules/work-management/form-options-service";
import type { TaskDetail } from "@/modules/work-management/task-query-service";
import { toDateInput, withCurrent } from "@/components/common/field-utils";
import { SelectField } from "@/components/common/fields";
import { toPeopleOptions, toTaskFieldOptions } from "../form-option-mappers";
import { TaskStatusTag } from "../tags";
import { AssigneeFields, TaskFields } from "../task-form-fields";
import styles from "@/components/common/records.module.css";

export async function TaskEditSection({
  detail,
  context,
}: {
  detail: TaskDetail;
  context: WorkContext;
}) {
  const { task } = detail;
  const options = toTaskFieldOptions(await listTaskFormOptions(context, "work.tasks.update"));

  return (
    <ActionPanel label="แก้ไขรายละเอียดงาน" size="small">
      <ActionForm
        action={updateTaskAction}
        fields={{ taskId: task.id }}
        submitLabel="บันทึกการแก้ไข"
        className={styles.form}
      >
        <TaskFields
          options={{
            departments: withCurrent(options.departments, {
              value: task.departmentId,
              label: task.department.name,
            }),
            teams: withCurrent(
              options.teams,
              task.team ? { value: task.team.id, label: task.team.name } : null,
            ),
            projects: withCurrent(
              options.projects,
              task.project
                ? { value: task.project.id, label: `${task.project.code} ${task.project.name}` }
                : null,
            ),
            workflows: withCurrent(options.workflows, {
              value: task.approvalWorkflow.id,
              label: task.approvalWorkflow.name,
            }),
          }}
          values={{
            title: task.title,
            description: task.description ?? "",
            departmentId: task.departmentId,
            teamId: task.teamId ?? "",
            projectId: task.projectId ?? "",
            priority: task.priority,
            startDate: toDateInput(task.startDate),
            dueDate: toDateInput(task.dueDate),
            minEvidenceCount: task.minEvidenceCount,
            approvalWorkflowId: task.approvalWorkflowId,
          }}
        />
      </ActionForm>
    </ActionPanel>
  );
}

export async function TaskAssigneeForm({
  detail,
  context,
}: {
  detail: TaskDetail;
  context: WorkContext;
}) {
  let people = toPeopleOptions(await listTaskFormOptions(context));
  // Current assignees stay selectable even if outside the picker's scope.
  for (const row of detail.assignees) {
    people = withCurrent(people, {
      value: row.personnelId,
      label: row.personnel.displayName,
    });
  }
  const primaryId = detail.assignees.find((row) => row.isPrimary)?.personnelId ?? "";
  const assigneeIds = detail.assignees.map((row) => row.personnelId);

  return (
    <ActionPanel
      label={assigneeIds.length > 0 ? "เปลี่ยนผู้รับผิดชอบ" : "มอบหมาย"}
      title="ผู้รับผิดชอบงาน"
      size="small"
    >
      <ActionForm
        action={setAssigneesAction}
        fields={{ taskId: detail.task.id }}
        submitLabel="บันทึกผู้รับผิดชอบ"
        className={styles.form}
      >
        <AssigneeFields people={people} primaryId={primaryId} assigneeIds={assigneeIds} />
      </ActionForm>
    </ActionPanel>
  );
}

export async function AddDependency({
  detail,
  context,
}: {
  detail: TaskDetail;
  context: WorkContext;
}) {
  const candidates = await listDependencyCandidates(detail.task.id, context);
  if (candidates.length === 0) return null;

  return (
    <ActionPanel label="เพิ่ม" title="เพิ่มงานที่ต้องทำก่อน" kind="dialog" size="small">
      <ActionForm
        action={addDependencyAction}
        fields={{ taskId: detail.task.id }}
        submitLabel="เพิ่มงานที่ต้องทำก่อน"
        className={styles.form}
      >
        <SelectField
          id="dependency-task"
          name="dependsOnTaskId"
          label="งานที่ต้องเสร็จก่อนเริ่มงานนี้"
          required
          emptyLabel="— เลือกงาน —"
          options={candidates.map((row) => ({
            value: row.id,
            label: `${row.taskNo} ${row.title}`,
          }))}
        />
      </ActionForm>
    </ActionPanel>
  );
}

export function TaskDependencies({ detail }: { detail: TaskDetail }) {
  const { task, dependencies, actions } = detail;

  return (
    <div className={styles.stack}>
      {dependencies.length === 0 ? (
        <span className={styles.meta}>ไม่มีงานที่ต้องทำก่อน</span>
      ) : (
        <ul className={styles.items}>
          {dependencies.map((dependency) => (
            <li key={dependency.id} className={styles.row}>
              <span>
                {dependency.title ? (
                  <Link href={`/work/tasks/${dependency.id}`}>
                    {dependency.taskNo} {dependency.title}
                  </Link>
                ) : (
                  `${dependency.taskNo} (ไม่มีสิทธิ์ดูรายละเอียด)`
                )}{" "}
                <TaskStatusTag status={dependency.status} />
              </span>
              {actions.canEdit ? (
                <ConfirmActionForm
                  action={removeDependencyAction}
                  fields={{ taskId: task.id, dependsOnTaskId: dependency.id }}
                  confirmText="ยืนยันนำงานที่ต้องทำก่อนนี้ออก?"
                  label="นำออก"
                  size="small"
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
