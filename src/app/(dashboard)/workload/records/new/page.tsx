import type { Metadata } from "next";
import { Alert } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { toDateInput } from "@/components/common/field-utils";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { createRecordAction } from "@/modules/personnel-workload/actions/record-actions";
import { itemOption, RecordFields } from "@/modules/personnel-workload/components/RecordFields";
import {
  listSelectableItems,
  listWorkloadPeriods,
} from "@/modules/personnel-workload/config-service";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "บันทึกภาระงาน" };

export default async function NewWorkloadRecordPage() {
  const { context } = await requireWorkPage("workload.records.record", "/workload/records/new");
  const [periods, items] = await Promise.all([
    listWorkloadPeriods({ status: "OPEN" }),
    listSelectableItems(),
  ]);
  const blocked = !context.personnelId
    ? "บัญชีนี้ยังไม่เชื่อมกับข้อมูลบุคลากรที่ปฏิบัติงานอยู่ กรุณาติดต่อผู้ดูแลระบบ"
    : periods.length === 0
      ? "ยังไม่มีรอบประเมินที่เปิดรับบันทึก"
      : items.length === 0
        ? "ยังไม่มีรายการภาระงานที่เปิดใช้งาน"
        : null;

  return (
    <>
      <PageHeader
        title="บันทึกภาระงาน"
        description="บันทึกเป็นร่างก่อน แนบหลักฐานแล้วจึงส่งตรวจ"
        extra={
          <LinkButton href="/workload/records" back>
            กลับรายการ
          </LinkButton>
        }
      />
      <SectionCard>
        {blocked ? (
          <Alert type="info" showIcon title={blocked} />
        ) : (
          <ActionForm action={createRecordAction} submitLabel="บันทึกร่าง" className={styles.form}>
            <RecordFields
              periods={periods.map((row) => ({ value: row.id, label: row.name }))}
              items={items.map(itemOption)}
              today={toDateInput(todayInBangkok())}
            />
          </ActionForm>
        )}
      </SectionCard>
    </>
  );
}
