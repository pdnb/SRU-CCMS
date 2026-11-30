import type { Metadata } from "next";
import Link from "next/link";
import { Button, Tag } from "antd";
import { FilterSelect } from "@/components/common/ListFilterForm";
import controls from "@/components/common/list-controls.module.css";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { formatThaiDate } from "@/lib/datetime/format";
import { singleValues, type SearchParams } from "@/lib/http/list-params";
import { getCalendarMonth, CALENDAR_TYPES } from "@/modules/calendar/calendar-service";
import { MonthGrid } from "@/modules/calendar/components/MonthGrid";
import { MonthNav, monthTitle } from "@/modules/calendar/components/MonthNav";
import { CALENDAR_TYPE_COLORS, CALENDAR_TYPE_LABELS } from "@/modules/calendar/labels";
import { calendarQuerySchema } from "@/modules/calendar/schemas";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { can } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ปฏิทินกลาง" };

const dayText = (day: string) => formatThaiDate(`${day}T00:00:00.000Z`, { dateStyle: "full" });

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage("calendar.events.read", "/calendar");
  const query = calendarQuerySchema.parse(singleValues(await searchParams));
  const today = todayInBangkok();
  const month = query.month ?? today.toISOString().slice(0, 7);
  const [data, departments] = await Promise.all([
    getCalendarMonth(
      { month, departmentId: query.departmentId, types: query.type ? [query.type] : undefined },
      context,
      today,
    ),
    allDepartmentOptions(),
  ]);

  const href = (target: string) => {
    const params = new URLSearchParams({ month: target });
    if (query.departmentId) params.set("departmentId", query.departmentId);
    if (query.type) params.set("type", query.type);
    return `/calendar?${params}`;
  };
  // Entries running over several days are listed once, under their first day shown.
  const firstShown = data.firstDay.toISOString().slice(0, 10);
  const byDay = new Map<string, typeof data.items>();
  for (const item of data.items) {
    const day = item.startDay < firstShown ? firstShown : item.startDay;
    byDay.set(day, [...(byDay.get(day) ?? []), item]);
  }

  return (
    <>
      <PageHeader
        title="ปฏิทินกลาง"
        description="กิจกรรม ตารางเวร บำรุงรักษา กำหนดส่งงาน และเป้าหมายโครงการ ตามสิทธิ์ของคุณ"
        extra={
          can(context, "calendar.events.manage") ? (
            <Link href="/calendar/events/new">
              <Button type="primary">สร้างกิจกรรม</Button>
            </Link>
          ) : null
        }
      />
      <div className={styles.stack}>
        <SectionCard>
          <form method="get" action="/calendar" className={controls.filterBar}>
            <div className={controls.filterField}>
              <label htmlFor="month" className={controls.filterLabel}>
                เดือน
              </label>
              <input
                id="month"
                name="month"
                type="month"
                className={controls.filterInput}
                defaultValue={month}
              />
            </div>
            <FilterSelect
              name="type"
              label="ประเภท"
              value={query.type ?? ""}
              options={[
                { value: "", label: "ทั้งหมด" },
                ...CALENDAR_TYPES.map((type) => ({
                  value: type,
                  label: CALENDAR_TYPE_LABELS[type],
                })),
              ]}
            />
            <FilterSelect
              name="departmentId"
              label="หน่วยงาน (รวมหน่วยย่อย)"
              value={query.departmentId ?? ""}
              options={[{ value: "", label: "ทั้งหมด" }, ...departments]}
            />
            <Button type="primary" htmlType="submit">
              แสดง
            </Button>
          </form>
          <MonthNav month={month} href={href} />
        </SectionCard>

        <SectionCard title={monthTitle(month)}>
          <MonthGrid
            firstDay={data.firstDay}
            lastDay={data.lastDay}
            today={today}
            items={data.items}
          />
        </SectionCard>

        <SectionCard title={`รายการในเดือนนี้ (${data.items.length})`}>
          {data.items.length === 0 ? (
            <span className={styles.meta}>ไม่มีรายการตามตัวกรองที่เลือก</span>
          ) : (
            <div className={styles.stack}>
              {[...byDay]
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([day, items]) => (
                  <section key={day} id={`day-${day}`}>
                    <strong>{dayText(day)}</strong>
                    <RecordList
                      entries={items.map((item) => ({
                        id: `${item.type}:${item.key}`,
                        title: (
                          <>
                            <Tag color={CALENDAR_TYPE_COLORS[item.type]}>
                              {CALENDAR_TYPE_LABELS[item.type]}
                            </Tag>
                            {item.href ? <Link href={item.href}>{item.title}</Link> : item.title}
                          </>
                        ),
                        by: [
                          item.time,
                          item.startDay !== item.endDay ? `ถึง ${dayText(item.endDay)}` : null,
                          item.detail,
                        ]
                          .filter(Boolean)
                          .join(" · "),
                      }))}
                    />
                  </section>
                ))}
            </div>
          )}
        </SectionCard>
      </div>
    </>
  );
}
