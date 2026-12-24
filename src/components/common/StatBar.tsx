/** Headline numbers, side by side. */
import type { ReactNode } from "react";
import Link from "next/link";
import { Card, Statistic } from "antd";
import styles from "./StatBar.module.css";

export interface Stat {
  title: string;
  value: string | number | null;
  /** The list that the number counts. */
  href?: string;
  /** Needs someone's attention; ignored while the number is zero. */
  alert?: boolean;
}

/** The numbers alone, for use inside a card. */
export function StatGrid({ items, children }: { items: Stat[]; children?: ReactNode }) {
  return (
    <div className={styles.stats}>
      {items.map(({ title, value, href, alert }) => {
        const statistic = (
          <Statistic
            title={title}
            value={value ?? "—"}
            styles={{ content: alert && value ? { color: "var(--app-danger)" } : {} }}
          />
        );

        return href ? (
          <Link key={title} href={href} className={styles.link}>
            {statistic}
          </Link>
        ) : (
          <div key={title}>{statistic}</div>
        );
      })}
      {children}
    </div>
  );
}

/** The headline numbers of a page, in a card of their own. */
export function StatBar({ items, children }: { items: Stat[]; children?: ReactNode }) {
  if (items.length === 0) return null;

  return (
    <div className={styles.bar} data-stat-bar="">
      <Card size="small">
        <StatGrid items={items}>{children}</StatGrid>
      </Card>
    </div>
  );
}
