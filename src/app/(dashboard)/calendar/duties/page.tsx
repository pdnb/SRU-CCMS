import { DataTable } from "@/components/common/DataTable";
import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { TextField } from "@/components/common/fields";
import { FilterBar, FilterInput, FilterSelect } from "@/components/common/ListFilterForm";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { cancelDutyAction } from "@/modules/calendar/actions/calendar-actions";
import { MonthNav, monthTitle } from "@/modules/calendar/components/MonthNav";
import { listDuties } from "@/modules/calendar/duty-service";
import { DUTY_TYPE_LABELS } from "@/modules/calendar/labels";
import { calendarQuerySchema } from "@/modules/calendar/schemas";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { pageNumber, paginate } from "@/modules/service-shared/paginate";
import { can } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ตารางเวร" };

export default async function DutyRosterPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage("calendar.events.read", "/calendar/duties");
  const params = await searchParams;
  const values = singleValues(params);
  const query = calendarQuerySchema.parse(values);
  const month = query.month ?? todayInBangkok().toISOString().slice(0, 7);
  const q = (values.q ?? "").trim().toLocaleLowerCase("th");
  const order = values.order === "desc" ? "desc" : "asc";
  const [duties, departments] = await Promise.all([
    listDuties({ month, departmentId: query.departmentId }, context),
    allDepartmentOptions(),
  ]);
  const matching = duties.filter((row) => !q || row.personName.toLocaleLowerCase("th").includes(q));
  if (order === "desc") matching.reverse();
  const result = paginate(matching, pageNumber(values.page));

  const href = (target: string) => {
    const next = new URLSearchParams({ month: target });
    if (query.departmentId) next.set("departmentId", query.departmentId);
    return `/calendar/duties?${next}`;
  };

  return (
    <>
      <PageHeader
        title="ตารางเวร"
        description="เวรที่สิ้นสุดแล้วเก็บเป็นประวัติ แก้ไขหรือยกเลิกไม่ได้"
        extra={
          can(context, "calendar.duties.manage") ? (
            <LinkButton href="/calendar/duties/new" type="primary">
              จัดเวร
            </LinkButton>
          ) : null
        }
      />
      <SectionCard title={`${monthTitle(month)} (${result.total})`}>
        <div className={styles.stack}>
          <FilterBar action="/calendar/duties" submitLabel="แสดง">
            <FilterInput name="month" label="เดือน" type="month" value={month} />
            <FilterInput name="q" label="ค้นหาชื่อ" value={values.q} />
            <FilterSelect
              name="departmentId"
              label="หน่วยงาน (รวมหน่วยย่อย)"
              value={query.departmentId ?? ""}
              options={[{ value: "", label: "ทั้งหมด" }, ...departments]}
            />
            <FilterSelect
              name="order"
              label="เรียงตามเวลาเริ่ม"
              value={order}
              options={[
                { value: "asc", label: "เก่าไปใหม่" },
                { value: "desc", label: "ใหม่ไปเก่า" },
              ]}
            />
          </FilterBar>
          <MonthNav month={month} href={href} />
          <DataTable
            minWidth={860}
            emptyText="ไม่มีเวรตามตัวกรองที่เลือก"
            columns={[
              { key: "person", title: "ผู้ปฏิบัติ" },
              { key: "type", title: "ประเภท", width: 150 },
              { key: "time", title: "เวลา", width: 200 },
              { key: "place", title: "สถานที่ / หมายเหตุ" },
              { key: "action", title: "จัดการ", width: 130 },
            ]}
            rows={result.rows.map((duty) => ({
              key: duty.id,
              cells: {
                person: { text: duty.personName, sub: duty.departmentName ?? undefined },
                type: DUTY_TYPE_LABELS[duty.type],
                time: {
                  text: formatThaiDateTime(duty.startsAt),
                  sub: `ถึง ${formatThaiDateTime(duty.endsAt)}`,
                },
                place: {
                  text: duty.location ?? "—",
                  sub:
                    (duty.cancelReason ? `เหตุผลที่ยกเลิก: ${duty.cancelReason}` : duty.note) ??
                    undefined,
                },
                action:
                  duty.status === "CANCELLED"
                    ? { tags: [{ label: "ยกเลิก" }] }
                    : duty.canCancel
                      ? {
                          node: (
                            <ActionPanel
                              label="ยกเลิกเวร"
                              title={`ยกเลิกเวรของ ${duty.personName}`}
                              kind="dialog"
                              size="small"
                              danger
                            >
                              <ActionForm
                                action={cancelDutyAction}
                                fields={{ dutyId: duty.id }}
                                submitLabel="ยืนยันยกเลิกเวร"
                                danger
                                className={styles.form}
                              >
                                <TextField
                                  id={`reason-${duty.id}`}
                                  name="reason"
                                  label="เหตุผล"
                                  required
                                  maxLength={500}
                                />
                              </ActionForm>
                            </ActionPanel>
                          ),
                        }
                      : null,
              },
            }))}
          />
          <PaginationLinks
            page={result.page}
            totalPages={result.totalPages}
            buildHref={(page) => pageHref("/calendar/duties", params, page)}
          />
        </div>
      </SectionCard>
    </>
  );
}
