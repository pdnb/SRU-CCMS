import { activeCell } from "@/components/common/field-utils";
import { DataTable } from "@/components/common/DataTable";
import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import { Space } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { withCurrent } from "@/components/common/field-utils";
import { PageHeader } from "@/components/common/PageHeader";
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
        <SectionCard
          title={`รอบรายงาน (${periods.length})`}
          extra={
            <ActionPanel label="เพิ่มรอบรายงาน" size="small">
              <KpiPeriodForm fiscalYears={years} />
            </ActionPanel>
          }
        >
          <DataTable
            minWidth={760}
            emptyText="ยังไม่มีรอบรายงาน"
            columns={[
              { key: "name", title: "รอบ" },
              { key: "dates", title: "ช่วงวันที่", width: 260 },
              { key: "status", title: "สถานะ", width: 120 },
              { key: "edit", title: "จัดการ", width: 240 },
            ]}
            rows={periods.map((period) => {
              const next = NEXT_STATUS[period.status];
              return {
                key: period.id,
                cells: {
                  name: { text: period.name, sub: period.code },
                  dates: {
                    text: `${dateText(period.startDate)} – ${dateText(period.endDate)}`,
                    sub: `ปีงบประมาณ ${period.fiscalYear.year}`,
                  },
                  status: {
                    tags: [
                      {
                        label: KPI_PERIOD_STATUS_LABELS[period.status],
                        color: period.status === "OPEN" ? "green" : undefined,
                      },
                    ],
                  },
                  edit: period.fiscalYear.isClosed
                    ? null
                    : {
                        node: (
                          <Space wrap size={8}>
                            <ActionPanel label="แก้ไข" title={`แก้ไขรอบ ${period.code}`} size="small">
                              <KpiPeriodForm
                                fiscalYears={withCurrent(years, {
                                  value: period.fiscalYearId,
                                  label: `ปีงบประมาณ ${period.fiscalYear.year}`,
                                })}
                                values={period}
                              />
                            </ActionPanel>
                            <ActionForm
                              action={setKpiPeriodStatusAction}
                              fields={{ periodId: period.id, status: next }}
                              submitLabel={`เปลี่ยนเป็น: ${KPI_PERIOD_STATUS_LABELS[next]}`}
                              confirmText={`เปลี่ยนรอบ "${period.name}" เป็น "${KPI_PERIOD_STATUS_LABELS[next]}"?`}
                              primary={false}
                              size="small"
                            />
                          </Space>
                        ),
                      },
                },
              };
            })}
          />
        </SectionCard>

        <SectionCard
          title={`หมวดตัวชี้วัด (${categories.length})`}
          extra={
            <ActionPanel label="เพิ่มหมวด" size="small">
              <KpiCategoryForm />
            </ActionPanel>
          }
        >
          <DataTable
            emptyText="ยังไม่มีหมวดตัวชี้วัด"
            columns={[
              { key: "name", title: "หมวด" },
              { key: "status", title: "สถานะ", width: 130 },
              { key: "edit", title: "จัดการ", width: 110 },
            ]}
            rows={categories.map((category) => ({
              key: category.id,
              cells: {
                name: { text: category.name, sub: category.code },
                status: activeCell(category.isActive),
                edit: {
                  node: (
                    <ActionPanel label="แก้ไข" title={`แก้ไขหมวด ${category.code}`} size="small">
                      <KpiCategoryForm values={category} />
                    </ActionPanel>
                  ),
                },
              },
            }))}
          />
        </SectionCard>

        <SectionCard
          title={`ตัวชี้วัด (${definitions.length})`}
          extra={
            categories.length > 0 ? (
              <ActionPanel label="เพิ่มตัวชี้วัด" size="small">
                <KpiDefinitionForm categories={categoryOptions} />
              </ActionPanel>
            ) : null
          }
        >
          <DataTable
            minWidth={900}
            emptyText={categories.length === 0 ? "เพิ่มหมวดตัวชี้วัดก่อน" : "ยังไม่มีตัวชี้วัด"}
            columns={[
              { key: "name", title: "ตัวชี้วัด" },
              { key: "category", title: "หมวด", width: 160 },
              { key: "rule", title: "ทิศทาง / แหล่งข้อมูล", width: 220 },
              { key: "targets", title: "เป้าหมาย", width: 100, align: "right" },
              { key: "status", title: "สถานะ", width: 120 },
              { key: "edit", title: "จัดการ", width: 100 },
            ]}
            rows={definitions.map((definition) => ({
              key: definition.id,
              cells: {
                name: {
                  text: definition.name,
                  sub: [definition.code, definition.unitName, definition.description]
                    .filter(Boolean)
                    .join(" · "),
                },
                category: definition.category.name,
                rule: {
                  text: DIRECTION_LABELS[definition.direction],
                  sub: DATA_SOURCE_LABELS[definition.dataSource],
                },
                targets: definition._count.targets,
                status: activeCell(definition.isActive),
                edit: {
                  node: (
                    <ActionPanel label="แก้ไข" title={`แก้ไขตัวชี้วัด ${definition.code}`} size="small">
                      <KpiDefinitionForm categories={categoryOptions} values={definition} />
                    </ActionPanel>
                  ),
                },
              },
            }))}
          />
        </SectionCard>
      </div>
    </>
  );
}
