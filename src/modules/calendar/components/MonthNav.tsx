import Link from "next/link";
import { Button } from "antd";
import { formatThaiDate } from "@/lib/datetime/format";
import styles from "./calendar.module.css";

/** `YYYY-MM` moved by whole months. */
export function shiftMonth(month: string, by: number): string {
  const [year, index] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(year, index - 1 + by, 1)).toISOString().slice(0, 7);
}

export const monthTitle = (month: string): string =>
  formatThaiDate(`${month}-15T00:00:00.000Z`, { month: "long", year: "numeric" });

export function MonthNav({ month, href }: { month: string; href: (month: string) => string }) {
  return (
    <div className={styles.monthNav}>
      <Link href={href(shiftMonth(month, -1))}>
        <Button>เดือนก่อนหน้า</Button>
      </Link>
      <strong>{monthTitle(month)}</strong>
      <Link href={href(shiftMonth(month, 1))}>
        <Button>เดือนถัดไป</Button>
      </Link>
    </div>
  );
}
