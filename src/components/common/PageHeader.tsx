import type { ReactNode } from "react";
import { LinkButton } from "@/components/common/LinkButton";
import styles from "./PageHeader.module.css";

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** Status tags of the record, shown beside its title. */
  status?: ReactNode;
  back?: { href: string; label: string };
  /** Actions, with the main one last. */
  extra?: ReactNode;
}

export function PageHeader({ title, description, status, back, extra }: PageHeaderProps) {
  return (
    <div className={styles.header}>
      <div className={styles.titles}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{title}</h1>
          {status}
        </div>
        {description ? <div className={styles.description}>{description}</div> : null}
      </div>
      {back || extra ? (
        <div className={styles.extra}>
          {back ? (
            <LinkButton href={back.href} back>
              {back.label}
            </LinkButton>
          ) : null}
          {extra}
        </div>
      ) : null}
    </div>
  );
}
