import type { Metadata } from "next";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { createEventAction } from "@/modules/calendar/actions/calendar-actions";
import { EventFields } from "@/modules/calendar/components/EventFields";
import { departmentOptions } from "@/modules/service-shared/form-options";
import { scopeFor } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "สร้างกิจกรรม" };

export default async function NewEventPage() {
  const { context } = await requireWorkPage("calendar.events.manage", "/calendar/events/new");
  const departments = await departmentOptions(context, "calendar.events.manage");

  return (
    <>
      <PageHeader
        title="สร้างกิจกรรม"
        extra={
          <LinkButton href="/calendar" back>
            กลับปฏิทิน
          </LinkButton>
        }
      />
      <SectionCard>
        <ActionForm action={createEventAction} submitLabel="สร้างกิจกรรม" className={styles.form}>
          <EventFields
            departments={departments}
            organizationWide={scopeFor(context, "calendar.events.manage") === "ALL"}
          />
        </ActionForm>
      </SectionCard>
    </>
  );
}
