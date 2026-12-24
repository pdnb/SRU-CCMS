"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pagination } from "antd";
import { LeftOutlined, RightOutlined } from "@ant-design/icons";
import { isModifiedClick } from "@/components/common/LinkButton";
import styles from "./Pagination.module.css";

/** `firstHref` carries the active filters; only its `page` changes. */
export function PaginationBar({
  page,
  totalPages,
  firstHref,
}: {
  page: number;
  totalPages: number;
  firstHref: string;
}) {
  const router = useRouter();
  const [path, search = ""] = firstHref.split("?");
  const hrefOf = (target: number) => {
    const params = new URLSearchParams(search);
    params.set("page", String(target));
    return `${path}?${params}`;
  };
  // Ant Design's list item navigates; the link is there to be copied or opened
  // in a new tab.
  const onClick = (event: MouseEvent) =>
    isModifiedClick(event) ? event.stopPropagation() : event.preventDefault();

  return (
    <nav aria-label="เลือกหน้า" className={styles.root}>
      <Pagination
        // One "record" per page: the server decides how many rows a page has.
        pageSize={1}
        current={page}
        total={totalPages}
        showSizeChanger={false}
        showTotal={() => `หน้า ${page} จาก ${totalPages}`}
        onChange={(target) => router.push(hrefOf(target))}
        itemRender={(target, type, original) => {
          if (type === "jump-prev" || type === "jump-next") return original;
          const label = { page: `หน้า ${target}`, prev: "ก่อนหน้า", next: "ถัดไป" }[type];
          const content =
            type === "page" ? target : type === "prev" ? <LeftOutlined /> : <RightOutlined />;
          if ((type === "prev" && page <= 1) || (type === "next" && page >= totalPages)) {
            return (
              <button
                type="button"
                className="ant-pagination-item-link"
                disabled
                aria-label={label}
              >
                {content}
              </button>
            );
          }
          return (
            <Link
              href={hrefOf(target)}
              className={type === "page" ? undefined : `ant-pagination-item-link ${styles.arrow}`}
              aria-label={label}
              aria-current={type === "page" && target === page ? "page" : undefined}
              onClick={onClick}
            >
              {content}
            </Link>
          );
        }}
      />
    </nav>
  );
}
