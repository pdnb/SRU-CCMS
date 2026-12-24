import type { Metadata } from "next";
import { Alert, Col, Descriptions, Row, Space, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { FileUploadForm } from "@/components/common/FileUploadForm";
import { LinkButton } from "@/components/common/LinkButton";
import { toDateInput, withCurrent } from "@/components/common/field-utils";
import { SelectField, TextAreaField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { requireAnyPagePermission } from "@/lib/auth/page-guard";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { WORKLOAD_PERMISSIONS } from "@/modules/personnel-workload/access";
import {
  cancelRecordAction,
  decideRecordAction,
  deleteEvidenceAction,
  submitRecordAction,
  updateRecordAction,
} from "@/modules/personnel-workload/actions/record-actions";
import { itemOption, RecordFields } from "@/modules/personnel-workload/components/RecordFields";
import { listSelectableItems } from "@/modules/personnel-workload/config-service";
import {
  DECISION_LABELS,
  RECORD_STATUS_COLORS,
  RECORD_STATUS_LABELS,
} from "@/modules/personnel-workload/labels";
import { getRecordDetail } from "@/modules/personnel-workload/query-service";
import { dateText } from "@/modules/service-shared/present";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายละเอียดภาระงาน" };

const fileSize = (bytes: number) => `${Math.max(1, Math.ceil(bytes / 1024))} KB`;

export default async function WorkloadRecordPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const access = await requireAnyPagePermission(WORKLOAD_PERMISSIONS, "/workload/records");
  const context = await loadWorkContext(access.id);
  const { id } = await params;
  const detail = await loadOrNotFound(id, () => getRecordDetail(id, context));
  const { record, evidences, approvals } = detail;
  const items = detail.canEdit ? (await listSelectableItems()).map(itemOption) : [];
  const returned = record.status === "RETURNED" ? approvals[0] : undefined;

  return (
    <>
      <PageHeader
        title={record.title}
        description={`${record.personName} · ${record.periodName}`}
        extra={
          <Space wrap>
            <Tag color={RECORD_STATUS_COLORS[record.status]}>
              {RECORD_STATUS_LABELS[record.status]}
            </Tag>
            <LinkButton href="/workload/records" back>
              กลับรายการ
            </LinkButton>
          </Space>
        }
      />

      {(await searchParams).created === "1" && record.status === "DRAFT" ? (
        <Alert
          type="success"
          showIcon
          title="บันทึกร่างแล้ว แนบหลักฐานและส่งตรวจเมื่อพร้อม"
          style={{ marginBottom: 16 }}
        />
      ) : null}
      {returned?.comment ? (
        <Alert
          type="warning"
          showIcon
          title={`ส่งกลับแก้ไขโดย ${returned.decidedByName}`}
          description={returned.comment}
          style={{ marginBottom: 16 }}
        />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <div className={styles.stack}>
            <SectionCard title="ข้อมูลภาระงาน">
              <div className={styles.stack}>
                <Descriptions
                  column={{ xs: 1, md: 2 }}
                  size="small"
                  items={[
                    { key: "person", label: "บุคลากร", children: record.personName },
                    { key: "unit", label: "สังกัด ณ วันปฏิบัติ", children: record.departmentName },
                    { key: "category", label: "ด้าน", children: record.categoryName },
                    { key: "group", label: "กลุ่ม", children: record.groupName },
                    { key: "item", label: "รายการ", children: record.itemName },
                    { key: "date", label: "วันที่ปฏิบัติ", children: dateText(record.activityDate) },
                    {
                      key: "quantity",
                      label: "ปริมาณ",
                      children: `${record.quantity} ${record.unitName}`,
                    },
                    {
                      key: "score",
                      label: "ค่าภาระงาน",
                      children: `${record.totalScore} (${record.scorePerUnit} ต่อ${record.unitName})`,
                    },
                  ]}
                />
                <div className={styles.preWrap}>{record.description ?? "ไม่มีรายละเอียด"}</div>
                {record.itemDescription ? (
                  <span className={styles.hint}>เกณฑ์ของรายการ: {record.itemDescription}</span>
                ) : null}
                {detail.canEdit ? (
                  <details className={styles.disclosure}>
                    <summary>แก้ไขบันทึก</summary>
                    <ActionForm
                      action={updateRecordAction}
                      fields={{ recordId: record.id }}
                      submitLabel="บันทึกการแก้ไข"
                      primary={false}
                      className={styles.form}
                    >
                      <RecordFields
                        periods={[{ value: record.periodId, label: record.periodName }]}
                        items={withCurrent(items, {
                          value: record.itemId,
                          label: `${record.itemName} (ปิดใช้งานแล้ว)`,
                        })}
                        today={toDateInput(todayInBangkok())}
                        values={{
                          periodId: record.periodId,
                          itemId: record.itemId,
                          activityDate: toDateInput(record.activityDate),
                          title: record.title,
                          description: record.description ?? "",
                          quantity: record.quantity,
                        }}
                      />
                    </ActionForm>
                  </details>
                ) : null}
              </div>
            </SectionCard>

            <SectionCard title={`หลักฐาน (${evidences.length})`}>
              <div className={styles.stack}>
                {record.minEvidenceCount > 0 ? (
                  <span className={styles.hint}>
                    รายการนี้ต้องมีหลักฐานอย่างน้อย {record.minEvidenceCount} ไฟล์
                  </span>
                ) : null}
                <RecordList
                  emptyText="ยังไม่มีหลักฐาน"
                  entries={evidences.map((file) => ({
                    id: file.id,
                    title: <a href={`/api/workload-evidence/${file.id}`}>{file.originalName}</a>,
                    by: `${file.uploadedByName} · ${fileSize(file.sizeBytes)}`,
                    at: file.createdAt,
                    extra: detail.canEdit ? (
                      <ActionForm
                        action={deleteEvidenceAction}
                        fields={{ recordId: record.id, evidenceId: file.id }}
                        submitLabel="ลบหลักฐาน"
                        confirmText={`ลบไฟล์ "${file.originalName}"?`}
                        primary={false}
                        danger
                        size="small"
                      />
                    ) : null,
                  }))}
                />
                {detail.canEdit ? (
                  <FileUploadForm endpoint={`/api/workload-records/${record.id}/evidence`} />
                ) : null}
              </div>
            </SectionCard>
          </div>
        </Col>

        <Col xs={24} xl={9}>
          <div className={styles.stack}>
            {detail.canEdit || detail.canCancel ? (
              <SectionCard title="การดำเนินการ">
                <div className={styles.stack}>
                  {detail.canEdit ? (
                    <ActionForm
                      action={submitRecordAction}
                      fields={{ recordId: record.id }}
                      submitLabel={record.status === "RETURNED" ? "ส่งตรวจอีกครั้ง" : "ส่งตรวจ"}
                      confirmText="ส่งบันทึกนี้ให้หัวหน้าตรวจรับ? ระหว่างตรวจจะแก้ไขไม่ได้"
                    />
                  ) : record.periodStatus !== "OPEN" ? (
                    <span className={styles.hint}>รอบประเมินไม่ได้เปิดรับบันทึก</span>
                  ) : null}
                  {detail.canCancel ? (
                    <ActionForm
                      action={cancelRecordAction}
                      fields={{ recordId: record.id }}
                      submitLabel="ยกเลิกบันทึก"
                      confirmText="ยกเลิกบันทึกนี้?"
                      primary={false}
                      danger
                    />
                  ) : null}
                </div>
              </SectionCard>
            ) : null}

            {detail.pendingApprovalId ? (
              <SectionCard title="ตรวจรับภาระงาน">
                <ActionForm
                  action={decideRecordAction}
                  fields={{ recordId: record.id, approvalId: detail.pendingApprovalId }}
                  submitLabel="บันทึกผลการตรวจ"
                  className={styles.form}
                >
                  <SelectField
                    id="decision"
                    name="decision"
                    label="ผลการตรวจ"
                    required
                    emptyLabel="เลือกผลการตรวจ"
                    options={[
                      { value: "VERIFY", label: "รับรอง" },
                      { value: "RETURN", label: "ส่งกลับแก้ไข" },
                      { value: "REJECT", label: "ไม่รับรอง" },
                    ]}
                  />
                  <TextAreaField
                    id="comment"
                    name="comment"
                    label="ความเห็น"
                    maxLength={2000}
                    hint="จำเป็นเมื่อส่งกลับหรือไม่รับรอง"
                  />
                </ActionForm>
              </SectionCard>
            ) : null}

            <SectionCard title="ประวัติการส่งและตรวจรับ">
              <RecordList
                emptyText="ยังไม่เคยส่งตรวจ"
                entries={approvals.map((approval) => ({
                  id: approval.id,
                  title: (
                    <strong>
                      รอบที่ {approval.round}: {DECISION_LABELS[approval.status]}
                    </strong>
                  ),
                  by: `ส่งโดย ${approval.submittedByName}`,
                  at: approval.submittedAt,
                  body: [
                    `เสนอ ${approval.quantity} ${record.unitName} = ${approval.totalScore} · หลักฐาน ${approval.evidenceCount} ไฟล์`,
                    approval.decidedByName && approval.decidedAt
                      ? `ตรวจโดย ${approval.decidedByName} · ${formatThaiDateTime(approval.decidedAt)}`
                      : null,
                    approval.comment ? `ความเห็น: ${approval.comment}` : null,
                  ]
                    .filter(Boolean)
                    .join("\n"),
                }))}
              />
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
