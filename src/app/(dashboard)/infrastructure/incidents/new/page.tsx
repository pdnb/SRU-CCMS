import type { Metadata } from "next";
import { Alert } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { toOptions } from "@/components/common/field-utils";
import { SelectField, TextAreaField, TextField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { singleValues, type SearchParams } from "@/lib/http/list-params";
import { listLinkableTickets } from "@/modules/helpdesk/ticket-query-service";
import { canReportOn } from "@/modules/infrastructure/access";
import { reportIncidentAction } from "@/modules/infrastructure/actions/infra-actions";
import { listSystemOptions } from "@/modules/infrastructure/form-options-service";
import { SEVERITY_LABELS } from "@/modules/infrastructure/labels";
import { personnelOptions } from "@/modules/service-shared/form-options";
import { bangkokInputValue } from "@/modules/service-shared/present";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "บันทึกเหตุขัดข้อง" };

export default async function NewIncidentPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage(
    "infrastructure.incidents.report",
    "/infrastructure/incidents/new",
  );
  const selected = singleValues(await searchParams).systemId ?? "";
  const [systems, personnel, tickets] = await Promise.all([
    listSystemOptions(context),
    personnelOptions(),
    listLinkableTickets(context),
  ]);
  const reportable = systems.filter((system) => canReportOn(context, system));

  return (
    <>
      <PageHeader
        title="บันทึกเหตุขัดข้อง"
        extra={
          <LinkButton href="/infrastructure/incidents" back>
            กลับรายการ
          </LinkButton>
        }
      />
      <SectionCard title="รายละเอียดเหตุการณ์">
        {reportable.length === 0 ? (
          <Alert
            type="warning"
            showIcon
            title="ไม่มีระบบในขอบเขตของคุณ"
            description="ต้องขึ้นทะเบียนระบบก่อน หรือคุณต้องเป็นผู้รับผิดชอบระบบนั้น"
          />
        ) : (
          <ActionForm
            action={reportIncidentAction}
            submitLabel="บันทึกเหตุขัดข้อง"
            className={styles.form}
          >
            <div className={styles.grid}>
              <SelectField
                id="systemId"
                name="systemId"
                label="ระบบที่ได้รับผลกระทบ"
                required
                emptyLabel="เลือกระบบ"
                options={reportable.map((row) => ({ value: row.id, label: row.label }))}
                defaultValue={reportable.some((row) => row.id === selected) ? selected : ""}
              />
              <SelectField
                id="severity"
                name="severity"
                label="ความรุนแรง"
                options={toOptions(SEVERITY_LABELS)}
                defaultValue="MEDIUM"
              />
              <TextField id="title" name="title" label="หัวข้อ" required maxLength={200} />
              <TextField
                id="occurredAt"
                name="occurredAt"
                label="เวลาเกิดเหตุ (เวลาไทย)"
                type="datetime-local"
                required
                defaultValue={bangkokInputValue(new Date())}
              />
              <SelectField
                id="ownerPersonnelId"
                name="ownerPersonnelId"
                label="ผู้รับผิดชอบเหตุ"
                emptyLabel="ไม่ระบุ"
                options={personnel}
              />
              <SelectField
                id="ticketId"
                name="ticketId"
                label="เรื่องแจ้ง Helpdesk ที่เกี่ยวข้อง"
                emptyLabel="ไม่ระบุ"
                options={tickets.map((row) => ({
                  value: row.id,
                  label: `${row.ticketNo} ${row.title}`,
                }))}
              />
            </div>
            <TextAreaField id="description" name="description" label="อาการที่พบ" required />
            <TextAreaField id="impact" name="impact" label="ผลกระทบ" />
          </ActionForm>
        )}
      </SectionCard>
    </>
  );
}
