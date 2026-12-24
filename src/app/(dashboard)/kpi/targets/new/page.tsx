import type { Metadata } from "next";
import { Alert } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { SelectField, TextAreaField, TextField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { createTargetAction } from "@/modules/kpi/actions/kpi-actions";
import { listKpiDefinitions, listKpiPeriods } from "@/modules/kpi/config-service";
import { DIRECTION_LABELS, ORGANIZATION_WIDE } from "@/modules/kpi/labels";
import { departmentOptions } from "@/modules/service-shared/form-options";
import { scopeFor } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "กำหนดค่าเป้าหมาย KPI" };

export default async function NewKpiTargetPage() {
  const { context } = await requireWorkPage("kpi.targets.manage", "/kpi/targets/new");
  const [definitions, periods, departments] = await Promise.all([
    listKpiDefinitions(),
    listKpiPeriods(),
    departmentOptions(context, "kpi.targets.manage"),
  ]);
  const active = definitions.filter((row) => row.isActive);
  const open = periods.filter((row) => row.status !== "CLOSED" && !row.fiscalYear.isClosed);
  const organizationWide = scopeFor(context, "kpi.targets.manage") === "ALL";
  const blocked =
    active.length === 0
      ? "ยังไม่มีตัวชี้วัดที่เปิดใช้งาน"
      : open.length === 0
        ? "ยังไม่มีรอบรายงานที่รับค่าเป้าหมาย"
        : !organizationWide && departments.length === 0
          ? "ไม่มีหน่วยงานในขอบเขตของคุณ"
          : null;

  return (
    <>
      <PageHeader
        title="กำหนดค่าเป้าหมาย KPI"
        extra={
          <LinkButton href="/kpi/targets" back>
            กลับรายการ
          </LinkButton>
        }
      />
      <SectionCard>
        {blocked ? (
          <Alert type="info" showIcon title={blocked} />
        ) : (
          <ActionForm
            action={createTargetAction}
            submitLabel="บันทึกค่าเป้าหมาย"
            className={styles.form}
          >
            <SelectField
              id="target-definition"
              name="definitionId"
              label="ตัวชี้วัด"
              required
              emptyLabel="— เลือกตัวชี้วัด —"
              options={active.map((row) => ({
                value: row.id,
                label: `${row.code} ${row.name} (${row.unitName}, ${DIRECTION_LABELS[row.direction]})`,
              }))}
            />
            <div className={styles.grid}>
              <SelectField
                id="target-period"
                name="periodId"
                label="รอบรายงาน"
                required
                options={open.map((row) => ({
                  value: row.id,
                  label: `${row.name} (ปีงบประมาณ ${row.fiscalYear.year})`,
                }))}
              />
              <SelectField
                id="target-department"
                name="departmentId"
                label="หน่วยงาน"
                emptyLabel={organizationWide ? ORGANIZATION_WIDE : undefined}
                options={departments}
              />
              <TextField
                id="target-value"
                name="targetValue"
                label="ค่าเป้าหมาย"
                inputMode="decimal"
                required
              />
              <TextField
                id="target-warning"
                name="warningValue"
                label="ค่าเตือน (ใกล้เป้า)"
                inputMode="decimal"
                hint="ค่าสูงดี: ต่ำกว่าเป้า · ค่าต่ำดี: สูงกว่าเป้า"
              />
            </div>
            <TextAreaField id="target-note" name="note" label="หมายเหตุ" maxLength={1000} />
          </ActionForm>
        )}
      </SectionCard>
    </>
  );
}
