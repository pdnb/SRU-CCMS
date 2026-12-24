"use client";

import Link from "next/link";
import { Calendar } from "antd";
import dayjs from "dayjs";
import { buddhistEra } from "@/components/common/buddhist-era";
import type { CalendarItem } from "@/modules/calendar/calendar-service";
import { CALENDAR_TYPE_LABELS } from "@/modules/calendar/labels";
import styles from "./calendar.module.css";

const PER_DAY = 3;

/** "Today" is the day in Bangkok, so the server and every browser agree on it. */
const MonthCalendar = Calendar.generateCalendar({
  ...buddhistEra,
  getNow: () => dayjs(new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10)),
});

/** Month view for wide screens. The agenda below it lists every entry. */
export function MonthGrid({ month, items }: { month: string; items: CalendarItem[] }) {
  const first = dayjs(`${month}-01`);

  return (
    <MonthCalendar
      className={styles.month}
      value={first}
      validRange={[first, first.endOf("month")]}
      headerRender={() => null}
      onSelect={(date) =>
        document.getElementById(`day-${date.format("YYYY-MM-DD")}`)?.scrollIntoView()
      }
      cellRender={(date) => {
        const day = date.format("YYYY-MM-DD");
        if (!day.startsWith(month)) return null;
        const entries = items.filter((item) => item.startDay <= day && day <= item.endDay);
        if (entries.length === 0) return null;

        return (
          <ul className={styles.entries} onClick={(event) => event.stopPropagation()}>
            {entries.slice(0, PER_DAY).map((item) => (
              <li key={`${item.type}:${item.key}`}>
                <Link
                  href={item.href ?? "/calendar"}
                  className={`${styles.entry} ${styles[item.type]}`}
                  title={`${CALENDAR_TYPE_LABELS[item.type]}: ${item.title}`}
                >
                  {item.title}
                </Link>
              </li>
            ))}
            {entries.length > PER_DAY ? (
              <li>
                <a href={`#day-${day}`} className={styles.more}>
                  อีก {entries.length - PER_DAY} รายการ
                </a>
              </li>
            ) : null}
          </ul>
        );
      }}
    />
  );
}
