import { Card } from "antd";
import type { ReactNode } from "react";
import styles from "./SectionCard.module.css";

interface SectionCardProps {
  title?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
}

export function SectionCard({ title, extra, children }: SectionCardProps) {
  return (
    <Card title={title} extra={extra} variant="outlined" className={styles.card}>
      {children}
    </Card>
  );
}
