import type { Metadata } from "next";
import { Alert, Descriptions } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { withCurrent } from "@/components/common/field-utils";
import { TextAreaField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDate, formatThaiDateTime } from "@/lib/datetime/format";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { cancelEventAction, updateEventAction } from "@/modules/calendar/actions/calendar-actions";
import { EventFields } from "@/modules/calendar/components/EventFields";
import { getEvent } from "@/modules/calendar/event-service";
import { CATEGORY_LABELS, VISIBILITY_LABELS } from "@/modules/calendar/labels";
import { departmentOptions } from "@/modules/service-shared/form-options";
import { scopeFor } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "กิจกรรม" };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { context } = await requireWorkPage("calendar.events.read", `/calendar/events/${id}`);
  const event = await loadOrNotFound(id, () => getEvent(id, context));
  const departments = event.canManage
    ? await departmentOptions(context, "calendar.events.manage")
    : [];
  const when = event.allDay
    ? `${formatThaiDate(event.startsAt)} – ${formatThaiDate(new Date(event.endsAt.getTime() - 1))} (ทั้งวัน)`
    : `${formatThaiDateTime(event.startsAt)} – ${formatThaiDateTime(event.endsAt)}`;

  return (
    <>
      <PageHeader
        title={event.title}
        extra={
          <LinkButton href="/calendar" back>
            กลับปฏิทิน
          </LinkButton>
        }
      />
      <div className={styles.stack}>
        {event.status === "CANCELLED" ? (
          <Alert type="warning" showIcon title={`ยกเลิกแล้ว: ${event.cancelReason}`} />
        ) : null}
        <SectionCard title="รายละเอียด">
          <Descriptions
            column={{ xs: 1, md: 2 }}
            items={[
              { key: "when", label: "เวลา", children: when },
              { key: "category", label: "หมวด", children: CATEGORY_LABELS[event.category] },
              { key: "place", label: "สถานที่", children: event.location ?? "—" },
              {
                key: "audience",
                label: "ผู้เห็นกิจกรรม",
                children: event.departmentName ?? VISIBILITY_LABELS[event.visibility],
              },
              { key: "by", label: "ผู้สร้าง", children: event.createdByName },
            ]}
          />
          {event.description ? <p className={styles.preWrap}>{event.description}</p> : null}
        </SectionCard>
        {event.canManage ? (
          <SectionCard title="จัดการกิจกรรม">
            <div className={styles.stack}>
              <details className={styles.disclosure}>
                <summary>แก้ไขกิจกรรม</summary>
                <ActionForm
                  action={updateEventAction}
                  fields={{ eventId: event.id }}
                  submitLabel="บันทึกการแก้ไข"
                  className={styles.form}
                >
                  <EventFields
                    departments={withCurrent(
                      departments,
                      event.departmentId
                        ? { value: event.departmentId, label: event.departmentName! }
                        : null,
                    )}
                    organizationWide={scopeFor(context, "calendar.events.manage") === "ALL"}
                    values={event}
                  />
                </ActionForm>
              </details>
              <details className={styles.disclosure}>
                <summary>ยกเลิกกิจกรรม</summary>
                <ActionForm
                  action={cancelEventAction}
                  fields={{ eventId: event.id }}
                  submitLabel="ยกเลิกกิจกรรม"
                  confirmText="ยืนยันการยกเลิกกิจกรรม?"
                  danger
                  primary={false}
                  className={styles.form}
                >
                  <TextAreaField
                    id="cancel-reason"
                    name="reason"
                    label="เหตุผลการยกเลิก"
                    required
                    maxLength={500}
                  />
                </ActionForm>
              </details>
            </div>
          </SectionCard>
        ) : null}
      </div>
    </>
  );
}
