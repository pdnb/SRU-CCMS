import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { CheckField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { requirePageUser } from "@/lib/auth/page-guard";
import { getMailConfig } from "@/lib/mail/config";
import { saveEmailPreferencesAction } from "@/modules/notification/actions/notification-actions";
import { CATEGORY_LABELS, NOTIFICATION_CATEGORIES } from "@/modules/notification/catalog";
import {
  getEmailPreferences,
  getNotificationSettings,
} from "@/modules/notification/settings-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "การรับอีเมลแจ้งเตือน" };

export default async function NotificationPreferencesPage() {
  const access = await requirePageUser("/notifications/settings");
  const [preferences, settings] = await Promise.all([
    getEmailPreferences(access.id),
    getNotificationSettings(),
  ]);
  const available = getMailConfig() !== null && settings.emailEnabled;

  return (
    <>
      <PageHeader
        title="การรับอีเมลแจ้งเตือน"
        description="การแจ้งเตือนในระบบแสดงเสมอ ตั้งค่านี้ควบคุมเฉพาะอีเมล"
        extra={<Link href="/notifications">กลับการแจ้งเตือน</Link>}
      />
      <SectionCard>
        {available ? null : <Alert type="info" showIcon message="ขณะนี้ระบบยังไม่เปิดส่งอีเมลแจ้งเตือน" />}
        {access.email ? null : (
          <Alert type="warning" showIcon message="บัญชีของคุณยังไม่มีอีเมล จึงจะไม่ได้รับอีเมล" />
        )}
        <ActionForm action={saveEmailPreferencesAction} submitLabel="บันทึก" className={styles.form}>
          {NOTIFICATION_CATEGORIES.map((category) => (
            <CheckField
              key={category}
              name={category}
              label={`ส่งอีเมลเรื่อง${CATEGORY_LABELS[category]}`}
              defaultChecked={preferences[category]}
            />
          ))}
        </ActionForm>
      </SectionCard>
    </>
  );
}
