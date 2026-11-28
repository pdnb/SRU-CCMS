import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Button } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { SelectField, TextAreaField, TextField, toOptions } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { createTicketAction } from "@/modules/helpdesk/actions/ticket-actions";
import { listTicketCategories } from "@/modules/helpdesk/config-service";
import { PRIORITY_LABELS } from "@/modules/helpdesk/labels";
import { listLinkableAssets } from "@/modules/helpdesk/ticket-query-service";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "แจ้งเรื่องใหม่" };

export default async function NewTicketPage() {
  const { context } = await requireWorkPage("helpdesk.tickets.create", "/helpdesk/tickets/new");
  const [categories, assets] = await Promise.all([
    listTicketCategories(true),
    listLinkableAssets(context),
  ]);

  return (
    <>
      <PageHeader
        title="แจ้งเรื่องใหม่"
        extra={
          <Link href="/helpdesk/tickets">
            <Button>กลับรายการ</Button>
          </Link>
        }
      />
      <SectionCard title="รายละเอียดปัญหาหรือคำขอบริการ">
        {categories.length === 0 ? (
          <Alert
            type="warning"
            showIcon
            message="ยังแจ้งเรื่องไม่ได้"
            description="ผู้ดูแลระบบยังไม่ได้ตั้งค่าหมวดหมู่เรื่องแจ้งบริการ"
          />
        ) : (
          <ActionForm action={createTicketAction} submitLabel="ส่งเรื่อง" className={styles.form}>
            <TextField id="title" name="title" label="หัวข้อ" required maxLength={200} />
            <TextAreaField
              id="description"
              name="description"
              label="อาการหรือสิ่งที่ต้องการ"
              required
              maxLength={5000}
              rows={5}
            />
            <div className={styles.grid}>
              <SelectField
                id="categoryId"
                name="categoryId"
                label="หมวดหมู่"
                required
                emptyLabel="เลือกหมวดหมู่"
                options={categories.map((row) => ({ value: row.id, label: row.name }))}
              />
              <SelectField
                id="priority"
                name="priority"
                label="ความสำคัญ"
                defaultValue="NORMAL"
                options={toOptions(PRIORITY_LABELS)}
              />
              <TextField id="location" name="location" label="สถานที่เกิดปัญหา" maxLength={200} />
              <SelectField
                id="assetId"
                name="assetId"
                label="ครุภัณฑ์ที่เกี่ยวข้อง"
                emptyLabel="ไม่ระบุ"
                options={assets.map((row) => ({
                  value: row.id,
                  label: `${row.assetCode} ${row.name}`,
                }))}
              />
              <TextField
                id="contactName"
                name="contactName"
                label="ผู้ติดต่อ (กรณีแจ้งแทน)"
                maxLength={200}
              />
              <TextField id="contactPhone" name="contactPhone" label="เบอร์ติดต่อ" maxLength={32} />
            </div>
          </ActionForm>
        )}
      </SectionCard>
    </>
  );
}
