import type { Metadata } from "next";
import { Alert } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { DataTable } from "@/components/common/DataTable";
import { CheckField, CheckGroup, TextField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { getMailConfig } from "@/lib/mail/config";
import { readWorkerHeartbeat } from "@/lib/queue/heartbeat";
import {
  retryDeliveryAction,
  saveNotificationSettingsAction,
} from "@/modules/notification/actions/notification-actions";
import { CATEGORY_LABELS, NOTIFICATION_CATEGORIES } from "@/modules/notification/catalog";
import { getDeliveryOverview } from "@/modules/notification/delivery-service";
import { getNotificationSettings } from "@/modules/notification/settings-service";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ตั้งค่าระบบ" };

export default async function SystemSettingsPage() {
  const { context } = await requireWorkPage("system.settings.manage", "/system/settings");
  const [settings, overview, heartbeat] = await Promise.all([
    getNotificationSettings(),
    getDeliveryOverview(context),
    readWorkerHeartbeat(),
  ]);
  const mail = getMailConfig();

  return (
    <>
      <PageHeader title="ตั้งค่าระบบ" description="การแจ้งเตือนและสถานะงานพื้นหลัง" />

      <div className={styles.stack}>
        <SectionCard title="การแจ้งเตือน">
          <div className={styles.stack}>
            {mail ? null : (
              <Alert
                type="warning"
                showIcon
                title="ยังไม่ได้ตั้งค่า SMTP (SMTP_HOST) ระบบจึงไม่ส่งอีเมล การแจ้งเตือนในระบบทำงานตามปกติ"
              />
            )}
            <ActionForm
              action={saveNotificationSettingsAction}
              submitLabel="บันทึกการตั้งค่า"
              className={styles.form}
            >
              <CheckField
                name="emailEnabled"
                label="ส่งอีเมลแจ้งเตือน"
                defaultChecked={settings.emailEnabled}
              />
              <CheckGroup label="หมวดที่ส่งอีเมล">
                {NOTIFICATION_CATEGORIES.map((category) => (
                  <CheckField
                    key={category}
                    name={category}
                    label={CATEGORY_LABELS[category]}
                    defaultChecked={settings.categories[category]}
                  />
                ))}
              </CheckGroup>
              <TextField
                id="due-soon-days"
                name="dueSoonDays"
                label="เตือนงานและบำรุงรักษาล่วงหน้า (วัน)"
                type="number"
                min={1}
                max={30}
                defaultValue={settings.dueSoonDays}
                required
              />
            </ActionForm>
          </div>
        </SectionCard>

        <SectionCard title="งานพื้นหลัง">
          <div className={styles.stack}>
            {heartbeat ? (
              <Alert
                type="success"
                showIcon
                title={`Worker ทำงานอยู่ (ล่าสุด ${formatThaiDateTime(heartbeat)})`}
              />
            ) : (
              <Alert
                type="error"
                showIcon
                title="ไม่พบสัญญาณจาก Worker: อีเมลและการเตือนตามกำหนดจะรอจนกว่า Worker จะทำงาน"
              />
            )}
            <span className={styles.meta}>
              อีเมลรอส่ง {overview.counts.PENDING ?? 0} · กำลังส่ง {overview.counts.SENDING ?? 0} ·
              ส่งแล้ว {overview.counts.SENT ?? 0} · ข้าม {overview.counts.SKIPPED ?? 0} · ไม่สำเร็จ{" "}
              {overview.counts.FAILED ?? 0}
            </span>
            <DataTable
              minWidth={720}
              emptyText="ไม่มีอีเมลที่ส่งไม่สำเร็จ"
              columns={[
                { key: "subject", title: "เรื่อง" },
                { key: "error", title: "สาเหตุ" },
                { key: "at", title: "ล่าสุด", width: 180 },
                { key: "retry", title: "จัดการ", width: 120 },
              ]}
              rows={overview.failures.map((row) => ({
                key: row.id,
                cells: {
                  subject: { text: row.title, sub: row.body },
                  error: { text: row.lastError ?? "—", sub: `พยายาม ${row.attempts} ครั้ง` },
                  at: formatThaiDateTime(row.updatedAt),
                  retry: {
                    node: (
                      <ActionForm
                        action={retryDeliveryAction}
                        fields={{ deliveryId: row.id }}
                        submitLabel={`ส่งใหม่: ${row.body}`}
                        primary={false}
                        size="small"
                      />
                    ),
                  },
                },
              }))}
            />
          </div>
        </SectionCard>
      </div>
    </>
  );
}
