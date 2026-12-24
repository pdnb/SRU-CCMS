import type { Metadata } from "next";
import Link from "next/link";
import { Col, Descriptions, Row, Space, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { toOptions, withCurrent } from "@/components/common/field-utils";
import { SelectField, TextAreaField, TextField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { RecordList } from "@/components/common/RecordList";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import {
  addIncidentNoteAction,
  cancelIncidentAction,
  closeIncidentAction,
  investigateIncidentAction,
  reopenIncidentAction,
  resolveIncidentAction,
  updateIncidentAction,
} from "@/modules/infrastructure/actions/infra-actions";
import { getIncidentDetail } from "@/modules/infrastructure/infra-query-service";
import {
  INCIDENT_STATUS_COLORS,
  INCIDENT_STATUS_LABELS,
  SEVERITY_COLORS,
  SEVERITY_LABELS,
} from "@/modules/infrastructure/labels";
import { personnelOptions } from "@/modules/service-shared/form-options";
import { bangkokInputValue } from "@/modules/service-shared/present";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายละเอียดเหตุขัดข้อง" };

export default async function IncidentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { context } = await requireWorkPage(
    "infrastructure.systems.read",
    "/infrastructure/incidents",
  );
  const { id } = await params;
  const detail = await loadOrNotFound(id, () => getIncidentDetail(id, context));
  const { incident, can } = detail;
  const personnel = can.update ? await personnelOptions() : [];
  const fields = { incidentId: incident.id };
  const form = { fields, className: styles.form };

  const info = [
    {
      key: "system",
      label: "ระบบ",
      children: (
        <Link href={`/infrastructure/systems/${incident.system.id}`}>
          {incident.system.code} {incident.system.name}
        </Link>
      ),
    },
    { key: "occurred", label: "เกิดเหตุ", children: formatThaiDateTime(incident.occurredAt) },
    {
      key: "resolved",
      label: "แก้ไขเสร็จ",
      children: incident.resolvedAt ? formatThaiDateTime(incident.resolvedAt) : "—",
    },
    {
      key: "duration",
      label: "ระยะเวลาขัดข้อง",
      children: detail.durationMinutes === null ? "—" : `${detail.durationMinutes} นาที`,
    },
    { key: "reporter", label: "ผู้บันทึก", children: detail.reportedByName },
    { key: "owner", label: "ผู้รับผิดชอบ", children: incident.owner?.displayName ?? "—" },
    {
      key: "ticket",
      label: "เรื่องแจ้ง",
      children: detail.ticket ? (
        <Link href={`/helpdesk/tickets/${detail.ticket.id}`}>{detail.ticket.ticketNo}</Link>
      ) : (
        "—"
      ),
    },
  ];

  const records = [
    ["อาการที่พบ", incident.description],
    ["ผลกระทบ", incident.impact],
    ["วิธีแก้ไข", incident.resolution],
    ["สาเหตุที่แท้จริง", incident.rootCause],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));

  return (
    <>
      <PageHeader
        title={incident.title}
        description={incident.incidentNo}
        extra={
          <Space wrap>
            <Tag color={INCIDENT_STATUS_COLORS[incident.status]}>
              {INCIDENT_STATUS_LABELS[incident.status]}
            </Tag>
            <Tag color={SEVERITY_COLORS[incident.severity]}>
              ความรุนแรง{SEVERITY_LABELS[incident.severity]}
            </Tag>
            <LinkButton href="/infrastructure/incidents" back>
              กลับรายการ
            </LinkButton>
          </Space>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <div className={styles.stack}>
            <SectionCard title="ข้อมูลเหตุการณ์">
              <div className={styles.stack}>
                <Descriptions column={{ xs: 1, md: 2 }} size="small" items={info} />
                {records.map(([label, value]) => (
                  <div key={label}>
                    <strong>{label}</strong>
                    <div className={styles.preWrap}>{value}</div>
                  </div>
                ))}
              </div>
            </SectionCard>

            <SectionCard title="การดำเนินการ">
              <div className={styles.stack}>
                {can.investigate ? (
                  <ActionForm {...form} action={investigateIncidentAction} submitLabel="เริ่มตรวจสอบ">
                    <TextField id="investigate-note" name="note" label="แนวทางตรวจสอบ" required />
                  </ActionForm>
                ) : null}
                {can.note ? (
                  <ActionForm
                    {...form}
                    action={addIncidentNoteAction}
                    submitLabel="บันทึกความคืบหน้า"
                    primary={false}
                    resetOnSuccess
                  >
                    <TextAreaField id="note" name="note" label="ความคืบหน้า" required />
                  </ActionForm>
                ) : null}
                {can.resolve ? (
                  <details className={styles.disclosure}>
                    <summary>บันทึกการแก้ไขเสร็จ</summary>
                    <ActionForm
                      {...form}
                      action={resolveIncidentAction}
                      submitLabel="บันทึกว่าแก้ไขแล้ว"
                    >
                      <TextField
                        id="resolvedAt"
                        name="resolvedAt"
                        label="เวลาที่แก้ไขเสร็จ (เวลาไทย)"
                        type="datetime-local"
                        required
                        defaultValue={bangkokInputValue(new Date())}
                      />
                      <TextAreaField id="resolution" name="resolution" label="วิธีแก้ไข" required />
                      <TextAreaField
                        id="resolve-cause"
                        name="rootCause"
                        label="สาเหตุที่แท้จริง (ถ้าทราบ)"
                      />
                    </ActionForm>
                  </details>
                ) : null}
                {can.close ? (
                  <ActionForm
                    {...form}
                    action={closeIncidentAction}
                    submitLabel="ปิดเหตุ"
                    confirmText="ปิดเหตุแล้วจะแก้ไขไม่ได้อีก ยืนยันหรือไม่"
                  >
                    <TextAreaField
                      id="close-cause"
                      name="rootCause"
                      label="สาเหตุที่แท้จริง"
                      defaultValue={incident.rootCause ?? ""}
                      required
                    />
                  </ActionForm>
                ) : null}
                {can.reopen ? (
                  <details className={styles.disclosure}>
                    <summary>อาการกลับมา เปิดตรวจสอบอีกครั้ง</summary>
                    <ActionForm
                      {...form}
                      action={reopenIncidentAction}
                      submitLabel="เปิดอีกครั้ง"
                      primary={false}
                    >
                      <TextField id="reopen-note" name="note" label="อาการที่พบ" required />
                    </ActionForm>
                  </details>
                ) : null}
                {can.update ? (
                  <details className={styles.disclosure}>
                    <summary>ปรับความรุนแรง ผลกระทบ และผู้รับผิดชอบ</summary>
                    <ActionForm
                      {...form}
                      action={updateIncidentAction}
                      submitLabel="บันทึกการประเมิน"
                      primary={false}
                    >
                      <div className={styles.grid}>
                        <SelectField
                          id="update-severity"
                          name="severity"
                          label="ความรุนแรง"
                          options={toOptions(SEVERITY_LABELS)}
                          defaultValue={incident.severity}
                        />
                        <SelectField
                          id="update-owner"
                          name="ownerPersonnelId"
                          label="ผู้รับผิดชอบ"
                          emptyLabel="ไม่ระบุ"
                          options={withCurrent(
                            personnel,
                            incident.ownerPersonnelId
                              ? {
                                  value: incident.ownerPersonnelId,
                                  label: incident.owner!.displayName,
                                }
                              : null,
                          )}
                          defaultValue={incident.ownerPersonnelId ?? ""}
                        />
                      </div>
                      <TextAreaField
                        id="update-impact"
                        name="impact"
                        label="ผลกระทบ"
                        defaultValue={incident.impact ?? ""}
                      />
                    </ActionForm>
                  </details>
                ) : null}
                {can.cancel ? (
                  <details className={styles.disclosure}>
                    <summary>ยกเลิก (แจ้งผิด)</summary>
                    <ActionForm
                      {...form}
                      action={cancelIncidentAction}
                      submitLabel="ยกเลิกเหตุ"
                      confirmText="ยืนยันการยกเลิกเหตุนี้ใช่หรือไม่"
                      danger
                    >
                      <TextField id="cancel-reason" name="reason" label="เหตุผล" required />
                    </ActionForm>
                  </details>
                ) : null}
                {!can.note && !can.close && !can.reopen && !can.update ? (
                  <span className={styles.meta}>ไม่มีการดำเนินการที่คุณทำได้</span>
                ) : null}
              </div>
            </SectionCard>
          </div>
        </Col>

        <Col xs={24} xl={10}>
          <div className={styles.stack}>
            <SectionCard title="ลำดับเหตุการณ์">
              <RecordList
                entries={detail.updates.map((row) => ({
                  id: row.id,
                  title:
                    row.fromStatus === row.toStatus
                      ? "บันทึกความคืบหน้า"
                      : INCIDENT_STATUS_LABELS[row.toStatus],
                  by: row.byName,
                  at: row.createdAt,
                  body: row.note,
                }))}
              />
            </SectionCard>
            {incident.maintenance.length > 0 ? (
              <SectionCard title="งานบำรุงรักษาที่เกี่ยวข้อง">
                <RecordList
                  entries={incident.maintenance.map((row) => ({
                    id: row.id,
                    title: row.title,
                    body: row.result,
                  }))}
                />
              </SectionCard>
            ) : null}
          </div>
        </Col>
      </Row>
    </>
  );
}
