import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import Link from "next/link";
import { Space, Descriptions, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { toDateInput, withCurrent } from "@/components/common/field-utils";
import { SelectField, TextAreaField, TextField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import {
  recordOccurrenceAction,
  skipOccurrenceAction,
  updateScheduleAction,
} from "@/modules/calendar/actions/maintenance-actions";
import { intervalText, OCCURRENCE_COLORS, OCCURRENCE_LABELS } from "@/modules/calendar/labels";
import { getScheduleDetail } from "@/modules/calendar/maintenance-schedule-service";
import { personnelOptions } from "@/modules/service-shared/form-options";
import { dateText } from "@/modules/service-shared/present";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "แผนบำรุงรักษา" };

export default async function SchedulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { context } = await requireWorkPage(
    "maintenance.schedules.read",
    `/maintenance/schedules/${id}`,
  );
  const schedule = await loadOrNotFound(id, () => getScheduleDetail(id, context));
  const people = schedule.canManage ? await personnelOptions() : [];
  const today = toDateInput(todayInBangkok());

  return (
    <>
      <PageHeader
        title={schedule.title}
        description={schedule.scheduleNo}
        back={{ href: "/maintenance/schedules", label: "กลับรายการ" }}
      />
      <div className={styles.stack}>
        <SectionCard
          title="ข้อมูลแผน"
          extra={
            schedule.canManage ? (
              <ActionPanel label="แก้ไขแผน" size="small">
                <ActionForm
                  action={updateScheduleAction}
                  fields={{ scheduleId: schedule.id }}
                  submitLabel="บันทึกการแก้ไข"
                  className={styles.form}
                >
                  <TextField
                    id="pm-edit-title"
                    name="title"
                    label="ชื่อแผน"
                    required
                    maxLength={200}
                    defaultValue={schedule.title}
                  />
                  <div className={styles.grid}>
                    <SelectField
                      id="pm-edit-assignee"
                      name="assigneePersonnelId"
                      label="ผู้รับผิดชอบ"
                      emptyLabel="— ไม่กำหนด —"
                      options={withCurrent(
                        people,
                        schedule.assigneePersonnelId
                          ? {
                              value: schedule.assigneePersonnelId,
                              label: schedule.assigneeName!,
                            }
                          : null,
                      )}
                      defaultValue={schedule.assigneePersonnelId ?? ""}
                    />
                    <TextField
                      id="pm-edit-end"
                      name="endDate"
                      label="วันสิ้นสุดแผน"
                      type="date"
                      defaultValue={toDateInput(schedule.endDate)}
                      hint="เปลี่ยนเป็นวันก่อนเมื่อวานไม่ได้ เพื่อไม่ให้งานค้างหายไป"
                    />
                  </div>
                  <TextAreaField
                    id="pm-edit-description"
                    name="description"
                    label="รายการตรวจ/รายละเอียด"
                    maxLength={2000}
                    defaultValue={schedule.description ?? ""}
                  />
                </ActionForm>
              </ActionPanel>
            ) : null
          }
        >
          <Descriptions
            column={{ xs: 1, md: 2 }}
            items={[
              {
                key: "target",
                label: "ทรัพย์สิน/ระบบ",
                children: <Link href={schedule.targetHref}>{schedule.targetName}</Link>,
              },
              { key: "department", label: "หน่วยงาน", children: schedule.departmentName },
              {
                key: "interval",
                label: "รอบ",
                children: intervalText(schedule.intervalValue, schedule.intervalUnit),
              },
              {
                key: "first",
                label: "ครบกำหนดแรก",
                children: dateText(schedule.firstDueDate),
              },
              { key: "end", label: "สิ้นสุดแผน", children: dateText(schedule.endDate) },
              { key: "assignee", label: "ผู้รับผิดชอบ", children: schedule.assigneeName ?? "—" },
              { key: "by", label: "ผู้สร้างแผน", children: schedule.createdByName },
            ]}
          />
          {schedule.description ? <p className={styles.preWrap}>{schedule.description}</p> : null}
        </SectionCard>

        <SectionCard title="รอบที่ยังไม่บันทึกผล">
          <RecordList
            emptyText="ไม่มีรอบที่ค้างหรือกำลังจะถึง"
            entries={schedule.open.map((occurrence) => {
              const due = toDateInput(occurrence.dueDate);
              return {
                id: due,
                title: (
                  <>
                    <strong>{dateText(occurrence.dueDate)}</strong>{" "}
                    <Tag color={OCCURRENCE_COLORS[occurrence.state]}>
                      {OCCURRENCE_LABELS[occurrence.state]}
                    </Tag>
                  </>
                ),
                extra: occurrence.recordable ? (
                  <Space wrap size={8}>
                    {schedule.canPerform ? (
                      <ActionPanel
                        label="บันทึกผลรอบ"
                        title={`บันทึกผลรอบ ${dateText(occurrence.dueDate)}`}
                        size="small"
                      >
                        <ActionForm
                          action={recordOccurrenceAction}
                          fields={{ scheduleId: schedule.id, dueDate: due }}
                          submitLabel="บันทึกว่าเสร็จ"
                          className={styles.form}
                        >
                          <div className={styles.grid}>
                            <TextField
                              id={`done-on-${due}`}
                              name="completedOn"
                              label="วันที่ดำเนินการเสร็จ"
                              type="date"
                              required
                              max={today}
                              defaultValue={today}
                            />
                            <TextField
                              id={`cost-${due}`}
                              name="cost"
                              label="ค่าใช้จ่าย (บาท)"
                              inputMode="decimal"
                            />
                          </div>
                          <TextAreaField
                            id={`result-${due}`}
                            name="result"
                            label="ผลการดำเนินการ"
                            required
                            maxLength={2000}
                          />
                        </ActionForm>
                      </ActionPanel>
                    ) : null}
                    {schedule.canManage ? (
                      <ActionPanel
                        label="ข้ามรอบ"
                        title={`ข้ามรอบ ${dateText(occurrence.dueDate)}`}
                        size="small"
                      >
                        <ActionForm
                          action={skipOccurrenceAction}
                          fields={{ scheduleId: schedule.id, dueDate: due }}
                          submitLabel="ข้ามรอบนี้"
                          confirmText="รอบที่ข้ามจะนับเป็นไม่เสร็จตามกำหนดใน KPI ยืนยันหรือไม่?"
                          primary={false}
                          danger
                          className={styles.form}
                        >
                          <TextAreaField
                            id={`skip-${due}`}
                            name="reason"
                            label="เหตุผล"
                            required
                            maxLength={2000}
                          />
                        </ActionForm>
                      </ActionPanel>
                    ) : null}
                  </Space>
                ) : null,
              };
            })}
          />
        </SectionCard>

        <SectionCard title={`ประวัติการบำรุงรักษา (${schedule.historyTotal})`}>
          <RecordList
            variant="timeline"
            emptyText="ยังไม่มีประวัติ"
            entries={schedule.history.map((record) => ({
              id: record.id,
              title: (
                <>
                  <strong>รอบ {dateText(record.dueDate)}</strong>{" "}
                  <Tag color={OCCURRENCE_COLORS[record.state]}>
                    {OCCURRENCE_LABELS[record.state]}
                  </Tag>
                </>
              ),
              by: [
                record.completedOn ? `เสร็จ ${dateText(record.completedOn)}` : null,
                `บันทึกโดย ${record.recordedByName}`,
              ]
                .filter(Boolean)
                .join(" · "),
              at: record.createdAt,
              body: record.result,
            }))}
          />
        </SectionCard>
      </div>
    </>
  );
}
