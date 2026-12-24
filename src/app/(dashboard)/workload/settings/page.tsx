import { EmptyState } from "@/components/common/EmptyState";
import { activeCell } from "@/components/common/field-utils";
import { DataTable } from "@/components/common/DataTable";
import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import { Card, Collapse, Space, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { withCurrent } from "@/components/common/field-utils";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { setWorkloadPeriodStatusAction } from "@/modules/personnel-workload/actions/config-actions";
import {
  CategoryForm,
  GroupForm,
  ItemForm,
  PeriodForm,
} from "@/modules/personnel-workload/components/ConfigForms";
import {
  listWorkloadHierarchy,
  listWorkloadPeriods,
} from "@/modules/personnel-workload/config-service";
import { PERIOD_STATUS_LABELS } from "@/modules/personnel-workload/labels";
import { PERIOD_TRANSITIONS } from "@/modules/personnel-workload/rules";
import { fiscalYearOptions } from "@/modules/project-budget/form-options";
import { dateText } from "@/modules/service-shared/present";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "เกณฑ์และรอบประเมินภาระงาน" };

const inactive = (isActive: boolean) => (isActive ? null : <Tag>ปิดใช้งาน</Tag>);

export default async function WorkloadSettingsPage() {
  await requireWorkPage("workload.config.manage", "/workload/settings");
  const [periods, categories, years] = await Promise.all([
    listWorkloadPeriods(),
    listWorkloadHierarchy(),
    fiscalYearOptions(true),
  ]);

  return (
    <>
      <PageHeader
        title="เกณฑ์และรอบประเมินภาระงาน"
        description="การแก้เกณฑ์ไม่เปลี่ยนค่าของบันทึกที่ส่งตรวจแล้ว"
      />
      <div className={styles.stack}>
        <SectionCard
          title={`รอบประเมิน (${periods.length})`}
          extra={
            <ActionPanel label="เพิ่มรอบประเมิน" size="small">
              <PeriodForm fiscalYears={years} />
            </ActionPanel>
          }
        >
          <DataTable
            minWidth={820}
            emptyText="ยังไม่มีรอบประเมิน"
            columns={[
              { key: "name", title: "รอบ" },
              { key: "dates", title: "ช่วงวันที่", width: 260 },
              { key: "records", title: "บันทึก", width: 90, align: "right" },
              { key: "status", title: "สถานะ", width: 120 },
              { key: "edit", title: "จัดการ", width: 260 },
            ]}
            rows={periods.map((period) => ({
              key: period.id,
              cells: {
                name: { text: period.name, sub: period.code },
                dates: {
                  text: `${dateText(period.startDate)} – ${dateText(period.endDate)}`,
                  sub: `ปีงบประมาณ ${period.fiscalYear.year}`,
                },
                records: period._count.records,
                status: {
                  tags: [
                    {
                      label: PERIOD_STATUS_LABELS[period.status],
                      color: period.status === "OPEN" ? "green" : undefined,
                    },
                  ],
                },
                edit: {
                  node: (
                    <Space wrap size={8}>
                      <ActionPanel label="แก้ไข" title={`แก้ไขรอบ ${period.code}`} size="small">
                        <PeriodForm
                          fiscalYears={withCurrent(years, {
                            value: period.fiscalYearId,
                            label: `ปีงบประมาณ ${period.fiscalYear.year}`,
                          })}
                          values={period}
                        />
                      </ActionPanel>
                      {PERIOD_TRANSITIONS[period.status].map((status) => (
                        <ActionForm
                          key={status}
                          action={setWorkloadPeriodStatusAction}
                          fields={{ periodId: period.id, status }}
                          submitLabel={`เปลี่ยนเป็น: ${PERIOD_STATUS_LABELS[status]}`}
                          confirmText={`เปลี่ยนรอบ "${period.name}" เป็น "${PERIOD_STATUS_LABELS[status]}"?`}
                          primary={false}
                          size="small"
                        />
                      ))}
                    </Space>
                  ),
                },
              },
            }))}
          />
        </SectionCard>

        <SectionCard
          title="ลำดับชั้นภาระงาน: ด้าน › กลุ่ม › รายการ"
          extra={
            <ActionPanel label="เพิ่มด้านภาระงาน" size="small">
              <CategoryForm />
            </ActionPanel>
          }
        >
          {categories.length === 0 ? (
            <EmptyState description="ยังไม่ได้กำหนดเกณฑ์ภาระงาน" />
          ) : (
            <Collapse
              defaultActiveKey={[categories[0]!.id]}
              items={categories.map((category) => ({
                key: category.id,
                label: (
                  <>
                    <strong>{category.name}</strong> · {category.code} {inactive(category.isActive)}
                  </>
                ),
                children: (
                  <div className={styles.stack}>
                    <Space wrap>
                      <ActionPanel label="แก้ไขด้าน" title={`แก้ไขด้าน ${category.code}`} size="small">
                        <CategoryForm values={category} />
                      </ActionPanel>
                      <ActionPanel
                        label="เพิ่มกลุ่ม"
                        title={`เพิ่มกลุ่มในด้าน ${category.code}`}
                        size="small"
                      >
                        <GroupForm categoryId={category.id} />
                      </ActionPanel>
                    </Space>
                    {category.groups.map((group) => (
                      <Card
                        key={group.id}
                        type="inner"
                        size="small"
                        title={
                          <>
                            {group.name} · {group.code} {inactive(group.isActive)}
                          </>
                        }
                        extra={
                          <Space wrap size={8}>
                            <ActionPanel
                              label="แก้ไขกลุ่ม"
                              title={`แก้ไขกลุ่ม ${group.code}`}
                              size="small"
                            >
                              <GroupForm categoryId={category.id} values={group} />
                            </ActionPanel>
                            <ActionPanel
                              label="เพิ่มรายการ"
                              title={`เพิ่มรายการในกลุ่ม ${group.code}`}
                              size="small"
                            >
                              <ItemForm groupId={group.id} />
                            </ActionPanel>
                          </Space>
                        }
                      >
                        <DataTable
                          minWidth={680}
                          emptyText="ยังไม่มีรายการในกลุ่มนี้"
                          columns={[
                            { key: "name", title: "รายการ" },
                            { key: "score", title: "ค่าภาระงาน", width: 160 },
                            { key: "evidence", title: "หลักฐานขั้นต่ำ", width: 130, align: "right" },
                            { key: "status", title: "สถานะ", width: 120 },
                            { key: "edit", title: "จัดการ", width: 100 },
                          ]}
                          rows={group.items.map((item) => ({
                            key: item.id,
                            cells: {
                              name: {
                                text: item.name,
                                sub: [item.code, item.description].filter(Boolean).join(" · "),
                              },
                              score: `${item.scorePerUnit.toFixed(2)} ต่อ${item.unitName}`,
                              evidence: `${item.minEvidenceCount} ไฟล์`,
                              status: activeCell(item.isActive),
                              edit: {
                                node: (
                                  <ActionPanel
                                    label="แก้ไข"
                                    title={`แก้ไขรายการ ${item.code}`}
                                    size="small"
                                  >
                                    <ItemForm
                                      groupId={group.id}
                                      values={{
                                        ...item,
                                        scorePerUnit: item.scorePerUnit.toFixed(2),
                                      }}
                                    />
                                  </ActionPanel>
                                ),
                              },
                            },
                          }))}
                        />
                      </Card>
                    ))}
                  </div>
                ),
              }))}
            />
          )}
        </SectionCard>
      </div>
    </>
  );
}
