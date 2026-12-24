/** Planning, budget and results shown on the project detail page. */
import { ActionPanel } from "@/components/common/ActionPanel";
import Link from "next/link";
import { Descriptions, Space, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { DataTable } from "@/components/common/DataTable";
import { toDateInput } from "@/components/common/field-utils";
import { TextAreaField, TextField } from "@/components/common/fields";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { formatThaiDateTime } from "@/lib/datetime/format";
import {
  addMilestoneAction,
  removeMilestoneAction,
  saveProjectResultAction,
  setProjectObjectiveAction,
  updateMilestoneAction,
} from "@/modules/project-budget/actions/project-planning-actions";
import type { getProjectPlanning } from "@/modules/project-budget/project-planning-service";
import { bahtText, dateText } from "@/modules/service-shared/present";

type Planning = Awaited<ReturnType<typeof getProjectPlanning>>;

const RESULT_FIELDS = [
  { name: "summary", label: "สรุปผลการดำเนินงาน" },
  { name: "outputs", label: "ผลผลิตและผลลัพธ์" },
  { name: "problems", label: "ปัญหาและอุปสรรค" },
  { name: "recommendations", label: "ข้อเสนอแนะ" },
] as const;

export function ProjectPlanningSections({
  projectId,
  planning,
}: {
  projectId: string;
  planning: Planning;
}) {
  const today = todayInBangkok();
  const done = planning.milestones.filter((row) => row.completedOn).length;

  return (
    <div className={styles.stack} style={{ marginTop: 16 }}>
      <SectionCard
        title={`แผนโครงการ (เป้าหมายสำเร็จ ${done} จาก ${planning.milestones.length})`}
        extra={
          <Space wrap>
            {planning.canEditPlan ? (
              <ActionPanel label="แก้ไขวัตถุประสงค์" kind="dialog" size="small">
                <ActionForm
                  action={setProjectObjectiveAction}
                  fields={{ projectId }}
                  submitLabel="บันทึกวัตถุประสงค์"
                  className={styles.form}
                >
                  <TextAreaField
                    id="objective"
                    name="objective"
                    label="วัตถุประสงค์"
                    maxLength={2000}
                    defaultValue={planning.objective ?? ""}
                  />
                </ActionForm>
              </ActionPanel>
            ) : null}
            {planning.canEditPlan ? (
              <ActionPanel label="เพิ่มเป้าหมาย" kind="dialog" size="small">
                <ActionForm
                  action={addMilestoneAction}
                  fields={{ projectId }}
                  submitLabel="เพิ่มเป้าหมาย"
                  resetOnSuccess
                  className={styles.form}
                >
                  <div className={styles.grid}>
                    <TextField
                      id="milestone-name"
                      name="name"
                      label="ชื่อเป้าหมาย"
                      required
                      maxLength={200}
                    />
                    <TextField
                      id="milestone-due"
                      name="dueDate"
                      type="date"
                      label="กำหนดเสร็จ"
                      required
                    />
                  </div>
                </ActionForm>
              </ActionPanel>
            ) : null}
          </Space>
        }
      >
        <div className={styles.stack}>
          <div>
            <strong>วัตถุประสงค์</strong>
            <div className={styles.preWrap}>{planning.objective ?? "ยังไม่ได้ระบุ"}</div>
          </div>

          <RecordList
            emptyText="ยังไม่มีเป้าหมายของโครงการ"
            entries={planning.milestones.map((milestone) => ({
              id: milestone.id,
              title: (
                <>
                  <strong>{milestone.name}</strong>{" "}
                  {milestone.completedOn ? (
                    <Tag color="green">สำเร็จ {dateText(milestone.completedOn)}</Tag>
                  ) : milestone.dueDate < today ? (
                    <Tag color="red">เกินกำหนด</Tag>
                  ) : (
                    <Tag>รอดำเนินการ</Tag>
                  )}
                </>
              ),
              by: `กำหนด ${dateText(milestone.dueDate)}`,
              extra: planning.canEditPlan ? (
                <ActionPanel label="ปรับปรุง" title={`ปรับปรุงเป้าหมาย ${milestone.name}`} size="small">
                  <div className={styles.stack}>
                    <ActionForm
                      action={updateMilestoneAction}
                      fields={{ projectId, milestoneId: milestone.id }}
                      submitLabel="บันทึกเป้าหมาย"
                      primary={false}
                      className={styles.form}
                    >
                      <TextField
                        id={`${milestone.id}-name`}
                        name="name"
                        label="ชื่อเป้าหมาย"
                        required
                        maxLength={200}
                        defaultValue={milestone.name}
                      />
                      <div className={styles.grid}>
                        <TextField
                          id={`${milestone.id}-due`}
                          name="dueDate"
                          type="date"
                          label="กำหนดเสร็จ"
                          required
                          defaultValue={toDateInput(milestone.dueDate)}
                        />
                        <TextField
                          id={`${milestone.id}-done`}
                          name="completedOn"
                          type="date"
                          label="วันที่ทำสำเร็จ"
                          max={toDateInput(today)}
                          defaultValue={toDateInput(milestone.completedOn)}
                          hint="เว้นว่างหากยังไม่สำเร็จ"
                        />
                      </div>
                    </ActionForm>
                    <ActionForm
                      action={removeMilestoneAction}
                      fields={{ projectId, milestoneId: milestone.id }}
                      submitLabel="ลบเป้าหมาย"
                      confirmText={`ลบเป้าหมาย "${milestone.name}"?`}
                      primary={false}
                      danger
                    />
                  </div>
                </ActionPanel>
              ) : null,
            }))}
          />
        </div>
      </SectionCard>

      {planning.budget ? (
        <SectionCard title="งบประมาณโครงการ (จากแผนที่ใช้งานหรือปิดแล้ว)">
          <div className={styles.stack}>
            <Descriptions
              column={{ xs: 1, md: 3 }}
              size="small"
              items={[
                { key: "a", label: "จัดสรร", children: bahtText(planning.budget.allocated) },
                { key: "s", label: "เบิกจ่าย", children: bahtText(planning.budget.spent) },
                { key: "r", label: "คงเหลือ", children: bahtText(planning.budget.remaining) },
              ]}
            />
            <DataTable
              minWidth={560}
              emptyText="ยังไม่มีงบประมาณที่ผูกกับโครงการนี้"
              columns={[
                { key: "item", title: "รายการ" },
                { key: "allocated", title: "จัดสรร", width: 160, align: "right" },
                { key: "spent", title: "เบิกจ่าย", width: 160, align: "right" },
              ]}
              rows={planning.budget.items.map((item) => ({
                key: item.id,
                cells: {
                  item: {
                    text: item.name,
                    href: `/budget/plans/${item.planId}`,
                    sub: item.planCode,
                  },
                  allocated: bahtText(item.allocated),
                  spent: bahtText(item.spent),
                },
              }))}
            />
            <Link href="/budget/reports">ดูสรุปงบประมาณทั้งปี</Link>
          </div>
        </SectionCard>
      ) : null}

      <SectionCard
        title="ผลโครงการ"
        extra={
          planning.canRecordResult ? (
            <ActionPanel label={planning.result ? "แก้ไขผลโครงการ" : "บันทึกผลโครงการ"} size="small">
              <ActionForm
                action={saveProjectResultAction}
                fields={{ projectId }}
                submitLabel="บันทึกผลโครงการ"
                className={styles.form}
              >
                {RESULT_FIELDS.map((field) => (
                  <TextAreaField
                    key={field.name}
                    id={`result-${field.name}`}
                    name={field.name}
                    label={field.label}
                    required={field.name === "summary"}
                    maxLength={5000}
                    defaultValue={planning.result?.[field.name] ?? ""}
                  />
                ))}
              </ActionForm>
            </ActionPanel>
          ) : null
        }
      >
        <div className={styles.stack}>
          {planning.result ? (
            <>
              {RESULT_FIELDS.map((field) => (
                <div key={field.name}>
                  <strong>{field.label}</strong>
                  <div className={styles.preWrap}>{planning.result?.[field.name] ?? "—"}</div>
                </div>
              ))}
              <span className={styles.meta}>
                บันทึกล่าสุดโดย {planning.result.recordedByName} ·{" "}
                {formatThaiDateTime(planning.result.updatedAt)}
              </span>
            </>
          ) : (
            <span className={styles.meta}>
              ยังไม่มีผลโครงการ บันทึกได้เมื่อโครงการกำลังดำเนินการหรือเสร็จสิ้น
            </span>
          )}
        </div>
      </SectionCard>
    </div>
  );
}
