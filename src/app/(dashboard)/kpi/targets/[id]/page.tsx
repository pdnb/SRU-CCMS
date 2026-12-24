import type { Metadata } from "next";
import { Descriptions, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { TextAreaField, TextField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import {
  confirmResultAction,
  recordResultAction,
  reopenResultAction,
  updateTargetAction,
} from "@/modules/kpi/actions/kpi-actions";
import {
  BASIS_LABELS,
  DATA_SOURCE_LABELS,
  DIRECTION_LABELS,
  KPI_STATUS_COLORS,
  KPI_STATUS_LABELS,
  ORGANIZATION_WIDE,
} from "@/modules/kpi/labels";
import { getKpiTarget } from "@/modules/kpi/query-service";
import { dateText } from "@/modules/service-shared/present";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ผลตัวชี้วัด" };

const ACTIVITY_LABELS: Readonly<Record<string, string>> = {
  "kpi.target.created": "กำหนดค่าเป้าหมาย",
  "kpi.target.updated": "แก้ไขค่าเป้าหมาย",
  "kpi.result.recorded": "บันทึกผล",
  "kpi.result.confirmed": "ยืนยันผล",
  "kpi.result.reopened": "เปิดผลกลับ",
};

export default async function KpiTargetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { context } = await requireWorkPage("kpi.reports.read", `/kpi/targets/${id}`);
  const target = await loadOrNotFound(id, () => getKpiTarget(id, context));
  const withUnit = (value: string | null) => (value === null ? "—" : `${value} ${target.unitName}`);

  return (
    <>
      <PageHeader
        title={target.definitionName}
        description={`${target.definitionCode} · ${target.periodName} · ${target.departmentName ?? ORGANIZATION_WIDE}`}
        extra={
          <LinkButton href="/kpi/targets" back>
            กลับรายการ
          </LinkButton>
        }
      />
      <div className={styles.stack}>
        <SectionCard
          title="ผลปัจจุบัน"
          extra={
            <Tag color={KPI_STATUS_COLORS[target.status]}>{KPI_STATUS_LABELS[target.status]}</Tag>
          }
        >
          <Descriptions
            column={{ xs: 1, md: 2 }}
            items={[
              { key: "actual", label: "ผล", children: <strong>{withUnit(target.value)}</strong> },
              { key: "basis", label: "ที่มาของค่า", children: BASIS_LABELS[target.basis] },
              { key: "target", label: "เป้าหมาย", children: withUnit(target.targetValue) },
              { key: "warning", label: "ค่าเตือน", children: withUnit(target.warningValue) },
              {
                key: "percent",
                label: "ร้อยละการบรรลุ",
                children: target.achievementPercent ? `${target.achievementPercent}%` : "—",
              },
              {
                key: "fraction",
                label: "ตัวตั้ง / ตัวหาร",
                children:
                  target.numerator === null
                    ? "—"
                    : `${target.numerator}${target.denominator === null ? "" : ` / ${target.denominator}`}`,
              },
              { key: "recorded", label: "ผู้บันทึก", children: target.recordedByName ?? "—" },
              {
                key: "confirmed",
                label: "ผู้ยืนยัน",
                children: target.confirmedAt
                  ? `${target.confirmedByName} · ${formatThaiDateTime(target.confirmedAt)}`
                  : "—",
              },
            ]}
          />
          {target.resultNote ? <p className={styles.preWrap}>{target.resultNote}</p> : null}
        </SectionCard>

        <SectionCard title="ข้อมูลตัวชี้วัด">
          <Descriptions
            column={{ xs: 1, md: 2 }}
            items={[
              { key: "category", label: "หมวด", children: target.categoryName },
              { key: "direction", label: "ทิศทาง", children: DIRECTION_LABELS[target.direction] },
              {
                key: "source",
                label: "แหล่งข้อมูล",
                children: DATA_SOURCE_LABELS[target.dataSource],
              },
              {
                key: "period",
                label: "ช่วงรอบ",
                children: `${dateText(target.periodStart)} – ${dateText(target.periodEnd)} (ปีงบประมาณ ${target.fiscalYear})`,
              },
            ]}
          />
          {target.description ? <p className={styles.preWrap}>{target.description}</p> : null}
          {target.targetNote ? <p className={styles.preWrap}>{target.targetNote}</p> : null}
        </SectionCard>

        {target.canRecord || target.canConfirm || target.canReopen || target.canEdit ? (
          <SectionCard title="การดำเนินการ">
            <div className={styles.stack}>
              {/* Always open: tying it to the data would fold away the success message. */}
              {target.canRecord ? (
                <details className={styles.disclosure} open>
                  <summary>บันทึกผล</summary>
                  <ActionForm
                    action={recordResultAction}
                    fields={{ targetId: target.targetId }}
                    submitLabel="บันทึกผลเป็นร่าง"
                    className={styles.form}
                  >
                    <TextField
                      id="result-value"
                      name="actualValue"
                      label={`ผล (${target.unitName})`}
                      inputMode="decimal"
                      required
                      defaultValue={target.value ?? ""}
                    />
                    <TextAreaField
                      id="result-note"
                      name="note"
                      label="ที่มาของข้อมูล/หมายเหตุ"
                      maxLength={2000}
                      defaultValue={target.resultNote ?? ""}
                    />
                  </ActionForm>
                </details>
              ) : null}
              {target.canConfirm ? (
                <ActionForm
                  action={confirmResultAction}
                  fields={{ targetId: target.targetId }}
                  submitLabel="ยืนยันและตรึงผล"
                  confirmText="เมื่อยืนยันแล้ว ค่าจะไม่เปลี่ยนตามข้อมูลใหม่ ยืนยันหรือไม่?"
                />
              ) : null}
              {target.canReopen ? (
                <details className={styles.disclosure}>
                  <summary>เปิดผลกลับเพื่อแก้ไข</summary>
                  <ActionForm
                    action={reopenResultAction}
                    fields={{ targetId: target.targetId }}
                    submitLabel="เปิดผลกลับ"
                    primary={false}
                    danger
                    className={styles.form}
                  >
                    <TextAreaField
                      id="reopen-reason"
                      name="reason"
                      label="เหตุผล"
                      required
                      maxLength={2000}
                    />
                  </ActionForm>
                </details>
              ) : null}
              {target.canEdit ? (
                <details className={styles.disclosure}>
                  <summary>แก้ไขค่าเป้าหมาย</summary>
                  <ActionForm
                    action={updateTargetAction}
                    fields={{ targetId: target.targetId }}
                    submitLabel="บันทึกค่าเป้าหมาย"
                    primary={false}
                    className={styles.form}
                  >
                    <div className={styles.grid}>
                      <TextField
                        id="edit-target"
                        name="targetValue"
                        label="ค่าเป้าหมาย"
                        inputMode="decimal"
                        required
                        defaultValue={target.targetValue}
                      />
                      <TextField
                        id="edit-warning"
                        name="warningValue"
                        label="ค่าเตือน"
                        inputMode="decimal"
                        defaultValue={target.warningValue ?? ""}
                      />
                    </div>
                    <TextAreaField
                      id="edit-note"
                      name="note"
                      label="หมายเหตุ"
                      maxLength={1000}
                      defaultValue={target.targetNote ?? ""}
                    />
                  </ActionForm>
                </details>
              ) : null}
            </div>
          </SectionCard>
        ) : null}

        <SectionCard title="ประวัติการดำเนินการ">
          <RecordList
            entries={target.activity.map((entry) => ({
              id: entry.id,
              title: ACTIVITY_LABELS[entry.action] ?? entry.action,
              by: entry.actorName,
              at: entry.at,
            }))}
          />
        </SectionCard>
      </div>
    </>
  );
}
