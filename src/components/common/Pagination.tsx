import Link from "next/link";
import styles from "./Pagination.module.css";

interface PaginationLinksProps {
  page: number;
  totalPages: number;
  buildHref: (page: number) => string;
}

export function PaginationLinks({ page, totalPages, buildHref }: PaginationLinksProps) {
  if (totalPages <= 1) {
    return null;
  }

  return (
    <div className={styles.root}>
      <span className={styles.info}>
        หน้า {page} จาก {totalPages}
      </span>
      <div className={styles.actions}>
        {page > 1 ? (
          <Link className={styles.link} href={buildHref(page - 1)}>
            ก่อนหน้า
          </Link>
        ) : (
          <span className={styles.disabled} aria-disabled="true" role="link">
            ก่อนหน้า
          </span>
        )}
        {page < totalPages ? (
          <Link className={styles.link} href={buildHref(page + 1)}>
            ถัดไป
          </Link>
        ) : (
          <span className={styles.disabled} aria-disabled="true" role="link">
            ถัดไป
          </span>
        )}
      </div>
    </div>
  );
}
