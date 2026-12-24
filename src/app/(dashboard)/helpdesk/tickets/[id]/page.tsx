import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Col, Descriptions, Rate, Row, Space, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { EmptyState } from "@/components/common/EmptyState";
import { CheckField, TextAreaField } from "@/components/common/fields";
import { FileUploadForm } from "@/components/common/FileUploadForm";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { RecordList } from "@/components/common/RecordList";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import {
  addTicketCommentAction,
  deleteTicketAttachmentAction,
} from "@/modules/helpdesk/actions/ticket-actions";
import { TicketActions } from "@/modules/helpdesk/components/TicketActions";
import {
  SlaMilestone,
  TicketPriorityTag,
  TicketStatusTag,
} from "@/modules/helpdesk/components/sla-tags";
import { listTicketCategories } from "@/modules/helpdesk/config-service";
import { HISTORY_ACTION_LABELS, TICKET_STATUS_LABELS } from "@/modules/helpdesk/labels";
import { slaElapsedPercent } from "@/modules/helpdesk/sla";
import { requireTicketPage } from "@/modules/helpdesk/page-access";
import { getTicketDetail, listAssignableStaff } from "@/modules/helpdesk/ticket-query-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายละเอียดเรื่องแจ้ง" };

const when = (value: Date | null) => (value ? formatThaiDateTime(value) : "—");

export default async function TicketDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, context } = await requireTicketPage("/helpdesk/tickets");
  const { id } = await params;
  const detail = await loadOrNotFound(id, () => getTicketDetail(id, context));
  const { ticket, can } = detail;
  const [assignees, categories] = await Promise.all([
    can.assign ? listAssignableStaff(id, context) : [],
    can.reclassify ? listTicketCategories() : [],
  ]);

  const info = [
    { key: "category", label: "หมวดหมู่", children: ticket.category.name },
    {
      key: "unit",
      label: "หน่วยงานผู้รับเรื่อง",
      children: [ticket.department.name, ticket.team?.name].filter(Boolean).join(" · "),
    },
    { key: "requester", label: "ผู้แจ้ง", children: detail.requesterName },
    {
      key: "contact",
      label: "ผู้ติดต่อ",
      children: [ticket.contactName, ticket.contactPhone].filter(Boolean).join(" · ") || "—",
    },
    { key: "location", label: "สถานที่", children: ticket.location ?? "—" },
    {
      key: "asset",
      label: "ครุภัณฑ์",
      children: ticket.asset ? (
        detail.canOpenAsset ? (
          <Link href={`/assets/registry/${ticket.asset.id}`}>
            {ticket.asset.assetCode} {ticket.asset.name}
          </Link>
        ) : (
          `${ticket.asset.assetCode} ${ticket.asset.name}`
        )
      ) : (
        "—"
      ),
    },
    { key: "assignee", label: "ผู้รับผิดชอบ", children: detail.assigneeName ?? "ยังไม่มอบหมาย" },
    { key: "created", label: "แจ้งเมื่อ", children: formatThaiDateTime(ticket.createdAt) },
  ];

  const elapsed = (due: Date | null, doneAt: Date | null, pausedAt: Date | null) =>
    slaElapsedPercent({ start: ticket.createdAt, due, doneAt, pausedAt, now: detail.asOf });

  return (
    <>
      <PageHeader
        title={ticket.title}
        description={ticket.ticketNo}
        status={
          <Space wrap size={4}>
            <TicketStatusTag status={ticket.status} />
            <TicketPriorityTag priority={ticket.priority} />
            {ticket.escalationLevel ? (
              <Tag color="volcano">ยกระดับ {ticket.escalationLevel}</Tag>
            ) : null}
          </Space>
        }
        back={{ href: "/helpdesk/tickets", label: "กลับรายการ" }}
        extra={
          <TicketActions
            detail={detail}
            assignees={assignees.map((row) => ({ value: row.id, label: row.displayName }))}
            categories={categories
              .filter((row) => row.isActive || row.id === ticket.categoryId)
              .map((row) => ({ value: row.id, label: row.name }))}
          />
        }
      />

      {(await searchParams).created === "1" ? (
        <Alert
          type="success"
          showIcon
          title={`รับเรื่องแล้ว เลขที่ ${ticket.ticketNo}`}
          style={{ marginBottom: 16 }}
        />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <div className={styles.stack}>
            <SectionCard title="ข้อมูลเรื่อง">
              <div className={styles.stack}>
                <div className={styles.preWrap}>{ticket.description}</div>
                <Descriptions column={{ xs: 1, md: 2 }} size="small" items={info} />
              </div>
            </SectionCard>

            {ticket.resolution ? (
              <SectionCard title="ผลการแก้ไข">
                <div className={styles.preWrap}>{ticket.resolution}</div>
                <div className={styles.meta}>
                  {detail.resolvedByName} · {when(ticket.resolvedAt)}
                </div>
                {ticket.status === "CLOSED" ? (
                  <div style={{ marginTop: 8 }}>
                    {ticket.closedWithoutConfirmation
                      ? `ปิดโดยเจ้าหน้าที่ (ไม่มีการยืนยันจากผู้แจ้ง): ${detail.closedByName}`
                      : `ผู้แจ้งยืนยันแล้ว · ความพึงพอใจ ${ticket.satisfactionRating}/5 `}
                    {ticket.satisfactionRating ? (
                      <Rate disabled value={ticket.satisfactionRating} aria-hidden />
                    ) : null}
                    {ticket.satisfactionComment ? (
                      <div className={styles.preWrap}>{ticket.satisfactionComment}</div>
                    ) : null}
                  </div>
                ) : null}
              </SectionCard>
            ) : null}

            <SectionCard title={`ไฟล์แนบ (${detail.attachments.length})`}>
              <div className={styles.stack}>
                <RecordList
                  emptyText="ยังไม่มีไฟล์แนบ"
                  entries={detail.attachments.map((file) => ({
                    id: file.id,
                    title: (
                      <a href={`/api/ticket-attachments/${file.id}`} download>
                        {file.name}
                      </a>
                    ),
                    by: `${file.uploadedByName} · ${Math.max(1, Math.round(file.sizeBytes / 1024))} KB`,
                    at: file.createdAt,
                    extra:
                      can.comment &&
                      (detail.manages || (can.attach && file.uploadedById === access.id)) ? (
                        <ActionForm
                          action={deleteTicketAttachmentAction}
                          fields={{ ticketId: ticket.id, attachmentId: file.id }}
                          submitLabel="ลบ"
                          confirmText="ยืนยันการลบไฟล์นี้ใช่หรือไม่"
                          size="small"
                          primary={false}
                          danger
                        />
                      ) : null,
                  }))}
                />
                {can.attach ? (
                  <FileUploadForm endpoint={`/api/tickets/${ticket.id}/attachments`} />
                ) : null}
              </div>
            </SectionCard>

            <SectionCard title={`การติดต่อและความคิดเห็น (${detail.comments.length})`}>
              <div className={styles.stack}>
                <RecordList
                  variant="comments"
                  emptyText="ยังไม่มีข้อความ"
                  entries={detail.comments.map((comment) => ({
                    id: comment.id,
                    title: comment.isInternal ? <Tag color="gold">บันทึกภายใน</Tag> : null,
                    by: comment.authorName,
                    at: comment.createdAt,
                    body: comment.body,
                  }))}
                />
                {can.comment ? (
                  <ActionForm
                    action={addTicketCommentAction}
                    fields={{ ticketId: ticket.id }}
                    submitLabel="ส่งข้อความ"
                    className={styles.form}
                    resetOnSuccess
                  >
                    <TextAreaField id="comment-body" name="body" label="ข้อความ" required />
                    {can.internalNote ? (
                      <CheckField name="isInternal" label="บันทึกภายใน (ผู้แจ้งมองไม่เห็น)" />
                    ) : null}
                  </ActionForm>
                ) : null}
              </div>
            </SectionCard>
          </div>
        </Col>

        <Col xs={24} xl={9}>
          <div className={styles.stack}>
            <SectionCard title="ระดับการให้บริการ (SLA)">
              {ticket.slaPolicy ? (
                <div className={styles.stack}>
                  <SlaMilestone
                    label="การตอบสนอง"
                    state={detail.sla.response}
                    percent={elapsed(ticket.responseDueAt, ticket.firstRespondedAt, null)}
                    due={ticket.responseDueAt}
                    doneLabel="ตอบสนองเมื่อ"
                    doneAt={ticket.firstRespondedAt}
                  />
                  <SlaMilestone
                    label="การแก้ไข"
                    state={detail.sla.resolution}
                    percent={elapsed(
                      ticket.resolutionDueAt,
                      ticket.resolvedAt,
                      ticket.waitingSince,
                    )}
                    due={ticket.resolutionDueAt}
                    doneLabel="แก้ไขเมื่อ"
                    doneAt={ticket.resolvedAt}
                  />
                  <span className={styles.meta}>นโยบาย: {ticket.slaPolicy.name}</span>
                </div>
              ) : (
                <EmptyState description="เรื่องนี้ไม่มีนโยบาย SLA" />
              )}
            </SectionCard>
            <SectionCard title="ประวัติการให้บริการ">
              <RecordList
                variant="timeline"
                entries={detail.timeline.map((entry) => ({
                  id: entry.id,
                  title:
                    entry.action === "STATUS" && entry.toStatus
                      ? `สถานะ: ${TICKET_STATUS_LABELS[entry.toStatus]}`
                      : (entry.detail ?? HISTORY_ACTION_LABELS[entry.action]),
                  by: entry.actorName,
                  at: entry.createdAt,
                  body: entry.note,
                }))}
              />
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
