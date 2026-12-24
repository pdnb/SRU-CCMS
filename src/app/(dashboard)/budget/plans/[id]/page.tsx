import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import { Alert, Col, Descriptions, Row, Space, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { DataTable } from "@/components/common/DataTable";
import { toDateInput, withCurrent } from "@/components/common/field-utils";
import { SelectField, TextField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import {
  adjustAllocationAction,
  createBudgetItemAction,
  recordExpenditureAction,
  reverseExpenditureAction,
  setBudgetPlanStatusAction,
  transferBudgetAction,
  updateBudgetItemAction,
  updateBudgetPlanAction,
} from "@/modules/project-budget/actions/budget-actions";
import {
  BudgetItemFields,
  BudgetPlanFields,
} from "@/modules/project-budget/components/BudgetFields";
import { BudgetStats } from "@/modules/project-budget/components/BudgetStats";
import {
  categoryOptions,
  fiscalYearOptions,
  fundableProjectOptions,
} from "@/modules/project-budget/form-options";
import {
  BUDGET_ACTIVITY_LABELS,
  BUDGET_PLAN_STATUS_COLORS,
  BUDGET_PLAN_STATUS_LABELS,
  FUNDING_SOURCE_LABELS,
  TRANSACTION_TYPE_LABELS,
} from "@/modules/project-budget/labels";
import { getBudgetPlanDetail } from "@/modules/project-budget/query-service";
import { BUDGET_PLAN_TRANSITIONS } from "@/modules/project-budget/rules";
import { departmentOptions } from "@/modules/service-shared/form-options";
import { bahtText, dateText } from "@/modules/service-shared/present";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายละเอียดแผนงบประมาณ" };

export default async function BudgetPlanDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { context } = await requireWorkPage("budget.plans.read", "/budget/plans");
  const { id } = await params;
  const detail = await loadOrNotFound(id, () => getBudgetPlanDetail(id, context));
  const { plan, summary, items, transactions } = detail;

  const editing = detail.canAllocate
    ? await Promise.all([
        fiscalYearOptions(true),
        departmentOptions(context, "budget.plans.manage"),
        categoryOptions(),
        fundableProjectOptions(plan.departmentId),
      ])
    : null;
  const itemOptions = items.map((item) => ({
    value: item.id,
    label: `${item.name} (คงเหลือ ${bahtText(item.remaining)})`,
  }));
  const reversible = transactions.filter((row) => row.type === "EXPENDITURE" && !row.reversed);
  const today = toDateInput(todayInBangkok());

  return (
    <>
      <PageHeader
        title={plan.name}
        description={`${plan.code} · ${plan.departmentName} · ปีงบประมาณ ${plan.fiscalYear}`}
        status={
          <Tag color={BUDGET_PLAN_STATUS_COLORS[plan.status]}>
            {BUDGET_PLAN_STATUS_LABELS[plan.status]}
          </Tag>
        }
        back={{ href: "/budget/plans", label: "กลับรายการแผน" }}
      />

      {(await searchParams).created === "1" ? (
        <Alert
          type="success"
          showIcon
          title="สร้างแผนงบประมาณเรียบร้อยแล้ว"
          style={{ marginBottom: 16 }}
        />
      ) : null}
      {plan.fiscalYearClosed ? (
        <Alert
          type="info"
          showIcon
          title="ปีงบประมาณของแผนนี้ปิดแล้ว ดูข้อมูลได้อย่างเดียว"
          style={{ marginBottom: 16 }}
        />
      ) : null}

      <div className={styles.stack}>
        <BudgetStats summary={summary} />

        <SectionCard title={`รายการงบประมาณ (${items.length})`}>
          <DataTable
            minWidth={800}
            emptyText="ยังไม่มีรายการงบประมาณ"
            columns={[
              { key: "item", title: "รายการ" },
              { key: "category", title: "หมวดรายจ่าย", width: 180 },
              { key: "allocated", title: "จัดสรร", width: 150, align: "right" },
              { key: "spent", title: "เบิกจ่าย", width: 150, align: "right" },
              { key: "remaining", title: "คงเหลือ", width: 150, align: "right" },
            ]}
            rows={items.map((item) => ({
              key: item.id,
              cells: {
                item: {
                  text: item.name,
                  sub: item.project
                    ? `โครงการ ${item.project.code} ${item.project.name}`
                    : undefined,
                },
                category: item.categoryName,
                allocated: bahtText(item.allocated),
                spent: bahtText(item.spent),
                remaining: bahtText(item.remaining),
              },
            }))}
          />
        </SectionCard>

        <Row gutter={[16, 16]}>
          <Col xs={24} xl={15}>
            <div className={styles.stack}>
              {detail.canSpend && items.length > 0 ? (
                <SectionCard title="บันทึกการเบิกจ่าย">
                  <ActionForm
                    action={recordExpenditureAction}
                    fields={{ planId: plan.id }}
                    submitLabel="บันทึกการเบิกจ่าย"
                    resetOnSuccess
                    className={styles.form}
                  >
                    <div className={styles.grid}>
                      <SelectField
                        id="spend-itemId"
                        name="itemId"
                        label="รายการ"
                        required
                        options={itemOptions}
                        emptyLabel="เลือกรายการ"
                      />
                      <TextField
                        id="spend-amount"
                        name="amount"
                        label="จำนวนเงิน (บาท)"
                        required
                        inputMode="decimal"
                      />
                      <TextField
                        id="spend-date"
                        name="transactionDate"
                        type="date"
                        label="วันที่เบิกจ่าย"
                        required
                        max={today}
                        defaultValue={today}
                      />
                      <TextField
                        id="spend-document"
                        name="documentNo"
                        label="เลขที่เอกสาร"
                        required
                        maxLength={64}
                      />
                    </div>
                    <TextField
                      id="spend-description"
                      name="description"
                      label="รายละเอียด"
                      required
                      maxLength={500}
                    />
                  </ActionForm>
                </SectionCard>
              ) : null}

              {editing ? (
                <SectionCard
                  title="จัดสรรงบประมาณ"
                  extra={
                    <Space wrap>
                      <ActionPanel label="เพิ่มรายการงบประมาณ" size="small">
                        <ActionForm
                          action={createBudgetItemAction}
                          fields={{ planId: plan.id }}
                          submitLabel="เพิ่มรายการ"
                          resetOnSuccess
                          className={styles.form}
                        >
                          <BudgetItemFields
                            idPrefix="new-item"
                            categories={editing[2]}
                            projects={editing[3]}
                          />
                          <TextField
                            id="new-item-initialAmount"
                            name="initialAmount"
                            label="จัดสรรเริ่มต้น (บาท)"
                            inputMode="decimal"
                            hint={`ยังไม่จัดสรร ${bahtText(summary.unallocated)}`}
                          />
                        </ActionForm>
                      </ActionPanel>
                      {items.length > 0 ? (
                        <ActionPanel label="จัดสรรเพิ่มหรือลดยอด" size="small">
                          <ActionForm
                            action={adjustAllocationAction}
                            fields={{ planId: plan.id }}
                            submitLabel="ปรับการจัดสรร"
                            resetOnSuccess
                            className={styles.form}
                          >
                            <SelectField
                              id="adjust-itemId"
                              name="itemId"
                              label="รายการ"
                              required
                              options={itemOptions}
                              emptyLabel="เลือกรายการ"
                            />
                            <SelectField
                              id="adjust-direction"
                              name="direction"
                              label="การปรับ"
                              required
                              options={[
                                { value: "ALLOCATION", label: "จัดสรรเพิ่ม" },
                                { value: "REDUCTION", label: "ลดการจัดสรร" },
                              ]}
                            />
                            <TextField
                              id="adjust-amount"
                              name="amount"
                              label="จำนวนเงิน (บาท)"
                              required
                              inputMode="decimal"
                            />
                            <TextField
                              id="adjust-description"
                              name="description"
                              label="เหตุผล"
                              required
                              maxLength={500}
                            />
                          </ActionForm>
                        </ActionPanel>
                      ) : null}
                      {items.length > 1 ? (
                        <ActionPanel label="โอนงบระหว่างรายการ" size="small">
                          <ActionForm
                            action={transferBudgetAction}
                            fields={{ planId: plan.id }}
                            submitLabel="โอนงบประมาณ"
                            resetOnSuccess
                            className={styles.form}
                          >
                            <SelectField
                              id="transfer-from"
                              name="fromItemId"
                              label="โอนจาก"
                              required
                              options={itemOptions}
                              emptyLabel="เลือกรายการต้นทาง"
                            />
                            <SelectField
                              id="transfer-to"
                              name="toItemId"
                              label="โอนไป"
                              required
                              options={itemOptions}
                              emptyLabel="เลือกรายการปลายทาง"
                            />
                            <TextField
                              id="transfer-amount"
                              name="amount"
                              label="จำนวนเงิน (บาท)"
                              required
                              inputMode="decimal"
                            />
                            <TextField
                              id="transfer-description"
                              name="description"
                              label="เหตุผล"
                              required
                              maxLength={500}
                            />
                          </ActionForm>
                        </ActionPanel>
                      ) : null}
                    </Space>
                  }
                >
                  <div className={styles.stack}>
                    {items.map((item) => (
                      <ActionPanel
                        key={item.id}
                        label="แก้ไข"
                        title={`แก้ไขรายการ: ${item.name}`}
                        size="small"
                      >
                        <ActionForm
                          action={updateBudgetItemAction}
                          fields={{ planId: plan.id, itemId: item.id }}
                          submitLabel="บันทึกรายการ"
                          primary={false}
                          className={styles.form}
                        >
                          {item.hasSpending ? (
                            <span className={styles.hint}>
                              รายการนี้เคยเบิกจ่ายแล้ว จึงเปลี่ยนหมวดหรือโครงการไม่ได้
                            </span>
                          ) : null}
                          <BudgetItemFields
                            idPrefix={`item-${item.id}`}
                            categories={withCurrent(editing[2], {
                              value: item.categoryId,
                              label: item.categoryName,
                            })}
                            projects={withCurrent(
                              editing[3],
                              item.project
                                ? { value: item.project.id, label: item.project.name }
                                : null,
                            )}
                            values={{
                              name: item.name,
                              categoryId: item.categoryId,
                              projectId: item.project?.id ?? "",
                            }}
                          />
                        </ActionForm>
                      </ActionPanel>
                    ))}
                  </div>
                </SectionCard>
              ) : null}

              <SectionCard title={`รายการเคลื่อนไหว (${detail.transactionTotal})`}>
                {detail.transactionTotal > transactions.length ? (
                  <p className={styles.hint}>แสดง {transactions.length} รายการล่าสุด</p>
                ) : null}
                <RecordList
                  emptyText="ยังไม่มีรายการเคลื่อนไหว"
                  entries={transactions.map((row) => ({
                    id: row.id,
                    title: (
                      <>
                        <strong>
                          {TRANSACTION_TYPE_LABELS[row.type]} {bahtText(row.amount)}
                        </strong>{" "}
                        · {row.itemName}
                        {row.reversed ? <Tag color="red">ถูกยกเลิกแล้ว</Tag> : null}
                      </>
                    ),
                    by: row.createdByName,
                    at: row.createdAt,
                    body: [
                      row.description,
                      row.documentNo ? `เอกสาร ${row.documentNo}` : null,
                      row.type === "EXPENDITURE"
                        ? `วันที่เบิกจ่าย ${dateText(row.transactionDate)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · "),
                    extra:
                      detail.canReverse && reversible.includes(row) ? (
                        <ActionPanel label="ยกเลิกการเบิกจ่ายนี้" size="small">
                          <ActionForm
                            action={reverseExpenditureAction}
                            fields={{ planId: plan.id, transactionId: row.id }}
                            submitLabel="ยืนยันการยกเลิก"
                            confirmText="ยกเลิกการเบิกจ่ายนี้เต็มจำนวน?"
                            danger
                            className={styles.form}
                          >
                            <TextField
                              id={`reverse-${row.id}`}
                              name="reason"
                              label="เหตุผล"
                              required
                              maxLength={500}
                            />
                          </ActionForm>
                        </ActionPanel>
                      ) : null,
                  }))}
                />
              </SectionCard>
            </div>
          </Col>

          <Col xs={24} xl={9}>
            <div className={styles.stack}>
              <SectionCard
                title="ข้อมูลแผน"
                extra={
                  editing ? (
                    <ActionPanel label="แก้ไขข้อมูลแผน" size="small">
                      <ActionForm
                        action={updateBudgetPlanAction}
                        fields={{ planId: plan.id }}
                        submitLabel="บันทึกการแก้ไข"
                        className={styles.form}
                      >
                        <BudgetPlanFields
                          fiscalYears={withCurrent(editing[0], {
                            value: plan.fiscalYearId,
                            label: `ปีงบประมาณ ${plan.fiscalYear}`,
                          })}
                          departments={withCurrent(editing[1], {
                            value: plan.departmentId,
                            label: plan.departmentName,
                          })}
                          values={{
                            code: plan.code,
                            name: plan.name,
                            fiscalYearId: plan.fiscalYearId,
                            departmentId: plan.departmentId,
                            fundingSource: plan.fundingSource,
                            fundingSourceName: plan.fundingSourceName ?? "",
                            totalAmount: plan.totalAmount,
                            note: plan.note ?? "",
                          }}
                        />
                      </ActionForm>
                    </ActionPanel>
                  ) : null
                }
              >
                <div className={styles.stack}>
                  <Descriptions
                    column={1}
                    size="small"
                    items={[
                      {
                        key: "source",
                        label: "แหล่งเงิน",
                        children:
                          plan.fundingSourceName ?? FUNDING_SOURCE_LABELS[plan.fundingSource],
                      },
                      { key: "unit", label: "หน่วยงาน", children: plan.departmentName },
                      { key: "year", label: "ปีงบประมาณ", children: plan.fiscalYear },
                      { key: "by", label: "ผู้สร้าง", children: plan.createdByName },
                      { key: "note", label: "หมายเหตุ", children: plan.note ?? "—" },
                    ]}
                  />
                </div>
              </SectionCard>

              {detail.canManage && BUDGET_PLAN_TRANSITIONS[plan.status].length > 0 ? (
                <SectionCard title="การดำเนินการ">
                  <Space wrap align="start">
                    {BUDGET_PLAN_TRANSITIONS[plan.status].map((status) => (
                      <ActionForm
                        key={status}
                        action={setBudgetPlanStatusAction}
                        fields={{ planId: plan.id, status }}
                        submitLabel={`เปลี่ยนเป็น: ${BUDGET_PLAN_STATUS_LABELS[status]}`}
                        confirmText={`เปลี่ยนสถานะแผนเป็น "${BUDGET_PLAN_STATUS_LABELS[status]}"?`}
                        primary={status === "ACTIVE"}
                        danger={status === "CANCELLED"}
                      />
                    ))}
                  </Space>
                </SectionCard>
              ) : null}

              <SectionCard title="ประวัติการเปลี่ยนแปลง">
                <RecordList
                  variant="timeline"
                  entries={detail.activity.map((entry) => ({
                    id: entry.id,
                    title: BUDGET_ACTIVITY_LABELS[entry.action] ?? entry.action,
                    by: entry.actorName,
                    at: entry.at,
                  }))}
                />
              </SectionCard>
            </div>
          </Col>
        </Row>
      </div>
    </>
  );
}
