import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Button } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import {
  SelectField,
  TextAreaField,
  TextField,
  toDateInput,
  toOptions,
} from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { createScheduleAction } from "@/modules/calendar/actions/maintenance-actions";
import { maintenanceTargetOptions } from "@/modules/calendar/form-options";
import { INTERVAL_LABELS } from "@/modules/calendar/labels";
import { personnelOptions } from "@/modules/service-shared/form-options";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "สร้างแผนบำรุงรักษา" };

export default async function NewSchedulePage() {
  const { context } = await requireWorkPage(
    "maintenance.schedules.manage",
    "/maintenance/schedules/new",
  );
  const [targets, people] = await Promise.all([
    maintenanceTargetOptions(context),
    personnelOptions(),
  ]);
  const today = toDateInput(todayInBangkok());

  return (
    <>
      <PageHeader
        title="สร้างแผนบำรุงรักษา"
        description="เมื่อบันทึกผลรอบแรกแล้ว จะเปลี่ยนทรัพย์สิน รอบ และวันครบกำหนดแรกไม่ได้"
        extra={
          <Link href="/maintenance/schedules">
            <Button>กลับรายการ</Button>
          </Link>
        }
      />
      <SectionCard>
        {targets.length === 0 ? (
          <Alert type="info" showIcon message="ไม่มีทรัพย์สินหรือระบบในขอบเขตของคุณ" />
        ) : (
          <ActionForm action={createScheduleAction} submitLabel="สร้างแผน" className={styles.form}>
            <TextField id="pm-title" name="title" label="ชื่อแผน" required maxLength={200} />
            <SelectField
              id="pm-target"
              name="target"
              label="ทรัพย์สินหรือระบบ"
              required
              emptyLabel="— เลือก —"
              options={targets}
            />
            <div className={styles.grid}>
              <TextField
                id="pm-interval"
                name="intervalValue"
                label="ทุก ๆ"
                type="number"
                min={1}
                max={365}
                required
                defaultValue={1}
              />
              <SelectField
                id="pm-unit"
                name="intervalUnit"
                label="หน่วยของรอบ"
                required
                options={toOptions(INTERVAL_LABELS)}
                defaultValue="MONTH"
              />
              <TextField
                id="pm-first"
                name="firstDueDate"
                label="วันครบกำหนดแรก"
                type="date"
                required
                min={today}
              />
              <TextField
                id="pm-end"
                name="endDate"
                label="วันสิ้นสุดแผน (ถ้ามี)"
                type="date"
                min={today}
              />
              <SelectField
                id="pm-assignee"
                name="assigneePersonnelId"
                label="ผู้รับผิดชอบ"
                emptyLabel="— ไม่กำหนด —"
                options={people}
              />
            </div>
            <TextAreaField
              id="pm-description"
              name="description"
              label="รายการตรวจ/รายละเอียด"
              maxLength={2000}
            />
          </ActionForm>
        )}
      </SectionCard>
    </>
  );
}
