import type { Metadata } from "next";
import { Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { withCurrent } from "@/components/common/field-utils";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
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
        <SectionCard title={`รอบประเมิน (${periods.length})`}>
          <div className={styles.stack}>
            <details className={styles.disclosure}>
              <summary>เพิ่มรอบประเมิน</summary>
              <PeriodForm fiscalYears={years} />
            </details>
            <RecordList
              emptyText="ยังไม่มีรอบประเมิน"
              entries={periods.map((period) => ({
                id: period.id,
                title: (
                  <>
                    <strong>{period.name}</strong> · {period.code}{" "}
                    <Tag color={period.status === "OPEN" ? "green" : "default"}>
                      {PERIOD_STATUS_LABELS[period.status]}
                    </Tag>
                  </>
                ),
                by: `ปีงบประมาณ ${period.fiscalYear.year} · ${dateText(period.startDate)} – ${dateText(period.endDate)} · ${period._count.records} บันทึก`,
                extra: (
                  <div className={styles.stack}>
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
                    <details className={styles.disclosure}>
                      <summary>แก้ไขรอบ {period.code}</summary>
                      <PeriodForm
                        fiscalYears={withCurrent(years, {
                          value: period.fiscalYearId,
                          label: `ปีงบประมาณ ${period.fiscalYear.year}`,
                        })}
                        values={period}
                      />
                    </details>
                  </div>
                ),
              }))}
            />
          </div>
        </SectionCard>

        <SectionCard title="ลำดับชั้นภาระงาน: ด้าน › กลุ่ม › รายการ">
          <div className={styles.stack}>
            <details className={styles.disclosure}>
              <summary>เพิ่มด้านภาระงาน</summary>
              <CategoryForm />
            </details>
            {categories.length === 0 ? (
              <span className={styles.meta}>ยังไม่ได้กำหนดเกณฑ์ภาระงาน</span>
            ) : null}
            {categories.map((category) => (
              <fieldset key={category.id} className={styles.fieldset}>
                <legend>
                  <strong>{category.name}</strong> · {category.code} {inactive(category.isActive)}
                </legend>
                <div className={styles.stack}>
                  <details className={styles.disclosure}>
                    <summary>แก้ไขด้าน {category.code}</summary>
                    <CategoryForm values={category} />
                  </details>
                  {category.groups.map((group) => (
                    <fieldset key={group.id} className={styles.fieldset}>
                      <legend>
                        {group.name} · {group.code} {inactive(group.isActive)}
                      </legend>
                      <div className={styles.stack}>
                        <details className={styles.disclosure}>
                          <summary>แก้ไขกลุ่ม {group.code}</summary>
                          <GroupForm categoryId={category.id} values={group} />
                        </details>
                        <RecordList
                          emptyText="ยังไม่มีรายการในกลุ่มนี้"
                          entries={group.items.map((item) => ({
                            id: item.id,
                            title: (
                              <>
                                <strong>{item.name}</strong> · {item.code} {inactive(item.isActive)}
                              </>
                            ),
                            by: `${item.scorePerUnit.toFixed(2)} ต่อ${item.unitName} · หลักฐานขั้นต่ำ ${item.minEvidenceCount} ไฟล์`,
                            body: item.description,
                            extra: (
                              <details className={styles.disclosure}>
                                <summary>แก้ไขรายการ {item.code}</summary>
                                <ItemForm
                                  groupId={group.id}
                                  values={{ ...item, scorePerUnit: item.scorePerUnit.toFixed(2) }}
                                />
                              </details>
                            ),
                          }))}
                        />
                        <details className={styles.disclosure}>
                          <summary>เพิ่มรายการในกลุ่ม {group.code}</summary>
                          <ItemForm groupId={group.id} />
                        </details>
                      </div>
                    </fieldset>
                  ))}
                  <details className={styles.disclosure}>
                    <summary>เพิ่มกลุ่มในด้าน {category.code}</summary>
                    <GroupForm categoryId={category.id} />
                  </details>
                </div>
              </fieldset>
            ))}
          </div>
        </SectionCard>
      </div>
    </>
  );
}
