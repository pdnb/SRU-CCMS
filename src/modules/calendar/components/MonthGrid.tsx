/** Month view, rendered on the server. The agenda below it lists every entry. */
import Link from "next/link";
import type { CalendarItem } from "@/modules/calendar/calendar-service";
import { CALENDAR_TYPE_LABELS } from "@/modules/calendar/labels";
import styles from "./calendar.module.css";

const WEEKDAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const PER_DAY = 3;
const DAY_MS = 86_400_000;

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export function MonthGrid({
  firstDay,
  lastDay,
  today,
  items,
}: {
  firstDay: Date;
  lastDay: Date;
  today: Date;
  items: CalendarItem[];
}) {
  const cells: Array<Date | null> = Array.from({ length: firstDay.getUTCDay() }, () => null);
  for (let time = firstDay.getTime(); time <= lastDay.getTime(); time += DAY_MS) {
    cells.push(new Date(time));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, week) =>
    cells.slice(week * 7, week * 7 + 7),
  );

  return (
    <div className={styles.scroll}>
      <table className={styles.grid}>
        <thead>
          <tr>
            {WEEKDAYS.map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, index) => (
            <tr key={index}>
              {week.map((date, column) => {
                if (!date) return <td key={column} />;
                const day = isoDay(date);
                const entries = items.filter((item) => item.startDay <= day && day <= item.endDay);
                return (
                  <td key={column} className={day === isoDay(today) ? styles.today : undefined}>
                    <span className={styles.number}>{date.getUTCDate()}</span>
                    <ul className={styles.entries}>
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
                    </ul>
                    {entries.length > PER_DAY ? (
                      <a href={`#day-${day}`} className={styles.more}>
                        อีก {entries.length - PER_DAY} รายการ
                      </a>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
