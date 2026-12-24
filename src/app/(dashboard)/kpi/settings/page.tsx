import type { Metadata } from "next";
import { Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { withCurrent } from "@/components/common/field-utils";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { setKpiPeriodStatusAction } from "@/modules/kpi/actions/kpi-actions";
import {
  KpiCategoryForm,
  KpiDefinitionForm,
  KpiPeriodForm,
} from "@/modules/kpi/components/KpiForms";
import {
  listKpiCategories,
  listKpiDefinitions,
  listKpiPeriods,
} from "@/modules/kpi/config-service";
import {
  DATA_SOURCE_LABELS,
  DIRECTION_LABELS,
  KPI_PERIOD_STATUS_LABELS,
} from "@/modules/kpi/labels";
import { fiscalYearOptions } from "@/modules/project-budget/form-options";
import { dateText } from "@/modules/service-shared/present";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ตั้งค่า KPI" };

const NEXT_STATUS = { DRAFT: "OPEN", OPEN: "CLOSED", CLOSED: "OPEN" } as const;

export default async function KpiSettingsPage() {
  await requireWorkPage("kpi.config.manage", "/kpi/settings");
  const [periods, categories, definitions, years] = await Promise.all([
    listKpiPeriods(),
    listKpiCategories(),
    listKpiDefinitions(),
    fiscalYearOptions(true),
  ]);
  const categoryOptions = categories.map((row) => ({ value: row.id, label: row.name }));

  return (
    <>
      <PageHeader
        title="ตั้งค่า KPI"
        description="เมื่อตัวชี้วัดมีค่าเป้าหมายแล้ว จะเปลี่ยนทิศทางและแหล่งข้อมูลไม่ได้"
      />
      <div className={styles.stack}>
        <SectionCard title={`รอบรายงาน (${periods.length})`}>
          <div className={styles.stack}>
            <details className={styles.disclosure}>
              <summary>เพิ่มรอบรายงาน</summary>
              <KpiPeriodForm fiscalYears={years} />
            </details>
            <RecordList
              emptyText="ยังไม่มีรอบรายงาน"
              entries={periods.map((period) => {
                const next = NEXT_STATUS[period.status];
                return {
                  id: period.id,
                  title: (
                    <>
                      <strong>{period.name}</strong> · {period.code}{" "}
                      <Tag color={period.status === "OPEN" ? "green" : "default"}>
                        {KPI_PERIOD_STATUS_LABELS[period.status]}
                      </Tag>
                    </>
                  ),
                  by: `ปีงบประมาณ ${period.fiscalYear.year} · ${dateText(period.startDate)} – ${dateText(period.endDate)}`,
                  extra: period.fiscalYear.isClosed ? null : (
                    <div className={styles.stack}>
                      <ActionForm
                        action={setKpiPeriodStatusAction}
                        fields={{ periodId: period.id, status: next }}
                        submitLabel={`เปลี่ยนเป็น: ${KPI_PERIOD_STATUS_LABELS[next]}`}
                        confirmText={`เปลี่ยนรอบ "${period.name}" เป็น "${KPI_PERIOD_STATUS_LABELS[next]}"?`}
                        primary={false}
                        size="small"
                      />
                      <details className={styles.disclosure}>
                        <summary>แก้ไขรอบ {period.code}</summary>
                        <KpiPeriodForm
                          fiscalYears={withCurrent(years, {
                            value: period.fiscalYearId,
                            label: `ปีงบประมาณ ${period.fiscalYear.year}`,
                          })}
                          values={period}
                        />
                      </details>
                    </div>
                  ),
                };
              })}
            />
          </div>
        </SectionCard>

        <SectionCard title={`หมวดตัวชี้วัด (${categories.length})`}>
          <div className={styles.stack}>
            <details className={styles.disclosure}>
              <summary>เพิ่มหมวด</summary>
              <KpiCategoryForm />
            </details>
            <RecordList
              emptyText="ยังไม่มีหมวดตัวชี้วัด"
              entries={categories.map((category) => ({
                id: category.id,
                title: (
                  <>
                    <strong>{category.name}</strong> · {category.code}{" "}
                    {category.isActive ? null : <Tag>ปิดใช้งาน</Tag>}
                  </>
                ),
                extra: (
                  <details className={styles.disclosure}>
                    <summary>แก้ไขหมวด {category.code}</summary>
                    <KpiCategoryForm values={category} />
                  </details>
                ),
              }))}
            />
          </div>
        </SectionCard>

        <SectionCard title={`ตัวชี้วัด (${definitions.length})`}>
          <div className={styles.stack}>
            {categories.length === 0 ? (
              <span className={styles.meta}>เพิ่มหมวดตัวชี้วัดก่อน</span>
            ) : (
              <details className={styles.disclosure}>
                <summary>เพิ่มตัวชี้วัด</summary>
                <KpiDefinitionForm categories={categoryOptions} />
              </details>
            )}
            <RecordList
              emptyText="ยังไม่มีตัวชี้วัด"
              entries={definitions.map((definition) => ({
                id: definition.id,
                title: (
                  <>
                    <strong>{definition.name}</strong> · {definition.code}{" "}
                    {definition.isActive ? null : <Tag>ปิดใช้งาน</Tag>}
                  </>
                ),
                by: [
                  definition.category.name,
                  definition.unitName,
                  DIRECTION_LABELS[definition.direction],
                  DATA_SOURCE_LABELS[definition.dataSource],
                  `${definition._count.targets} เป้าหมาย`,
                ].join(" · "),
                body: definition.description,
                extra: (
                  <details className={styles.disclosure}>
                    <summary>แก้ไขตัวชี้วัด {definition.code}</summary>
                    <KpiDefinitionForm categories={categoryOptions} values={definition} />
                  </details>
                ),
              }))}
            />
          </div>
        </SectionCard>
      </div>
    </>
  );
}
