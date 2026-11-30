import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Button } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { SelectField, TextAreaField, TextField, toOptions } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { createDutyAction } from "@/modules/calendar/actions/calendar-actions";
import { dutyPersonnelOptions } from "@/modules/calendar/duty-service";
import { DUTY_TYPE_LABELS } from "@/modules/calendar/labels";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "จัดเวร" };

export default async function NewDutyPage() {
  const { context } = await requireWorkPage("calendar.duties.manage", "/calendar/duties/new");
  const people = await dutyPersonnelOptions(context);

  return (
    <>
      <PageHeader
        title="จัดเวร"
        description="คนเดียวกันมีเวรซ้อนเวลากันไม่ได้ เวรหนึ่งรายการยาวไม่เกิน 24 ชั่วโมง"
        extra={
          <Link href="/calendar/duties">
            <Button>กลับตารางเวร</Button>
          </Link>
        }
      />
      <SectionCard>
        {people.length === 0 ? (
          <Alert type="info" showIcon message="ไม่มีบุคลากรในขอบเขตการจัดเวรของคุณ" />
        ) : (
          <ActionForm
            action={createDutyAction}
            submitLabel="บันทึกเวร"
            resetOnSuccess
            className={styles.form}
          >
            <div className={styles.grid}>
              <SelectField
                id="duty-person"
                name="personnelId"
                label="บุคลากร"
                required
                emptyLabel="— เลือกบุคลากร —"
                options={people}
              />
              <SelectField
                id="duty-type"
                name="type"
                label="ประเภทเวร"
                required
                options={toOptions(DUTY_TYPE_LABELS)}
              />
              <TextField
                id="duty-startsAt"
                name="startsAt"
                label="เริ่ม"
                type="datetime-local"
                required
              />
              <TextField
                id="duty-endsAt"
                name="endsAt"
                label="สิ้นสุด"
                type="datetime-local"
                required
              />
            </div>
            <TextField id="duty-location" name="location" label="สถานที่" maxLength={200} />
            <TextAreaField id="duty-note" name="note" label="หมายเหตุ" maxLength={1000} />
          </ActionForm>
        )}
      </SectionCard>
    </>
  );
}
