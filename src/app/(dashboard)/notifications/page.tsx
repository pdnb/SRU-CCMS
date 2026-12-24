import { NotificationFilter } from "@/modules/notification/components/NotificationFilter";
import { LinkButton } from "@/components/common/LinkButton";
import { EmptyState } from "@/components/common/EmptyState";
import { Button, Tag } from "antd";
import type { Metadata } from "next";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { requirePageUser } from "@/lib/auth/page-guard";
import { CATEGORY_LABELS } from "@/modules/notification/catalog";
import {
  markAllReadAction,
  openNotificationAction,
} from "@/modules/notification/actions/notification-actions";
import { countUnread, listNotifications } from "@/modules/notification/query-service";
import { pageNumber } from "@/modules/service-shared/paginate";
import styles from "./notifications.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "การแจ้งเตือน" };

const PAGE_SIZE = 20;

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const access = await requirePageUser("/notifications");
  const params = await searchParams;
  const values = singleValues(params);
  const unreadOnly = values.view === "unread";
  const page = pageNumber(values.page);
  const [{ rows, total }, unread] = await Promise.all([
    listNotifications(access.id, { page, pageSize: PAGE_SIZE, unreadOnly }),
    countUnread(access.id),
  ]);

  return (
    <>
      <PageHeader
        title="การแจ้งเตือน"
        description={`ยังไม่อ่าน ${unread} รายการ`}
        extra={<LinkButton href="/notifications/settings">ตั้งค่าการรับอีเมล</LinkButton>}
      />
      <SectionCard>
        <div className={styles.toolbar}>
          <NotificationFilter unreadOnly={unreadOnly} />
          {unread > 0 ? (
            <form action={markAllReadAction}>
              <Button htmlType="submit">ทำเครื่องหมายว่าอ่านแล้วทั้งหมด</Button>
            </form>
          ) : null}
        </div>

        {rows.length === 0 ? (
          <EmptyState description={unreadOnly ? "ไม่มีการแจ้งเตือนที่ยังไม่อ่าน" : "ยังไม่มีการแจ้งเตือน"} />
        ) : (
          <ul className={styles.list}>
            {rows.map((row) => (
              <li key={row.id} className={row.readAt ? styles.item : styles.unread}>
                <form action={openNotificationAction}>
                  <input type="hidden" name="notificationId" value={row.id} />
                  <Button htmlType="submit" type="text" block className={styles.open}>
                    <span className={styles.title}>
                      {row.readAt ? null : <Tag color="blue">ใหม่</Tag>}
                      {row.title}
                    </span>
                    <span>{row.body}</span>
                    <span className={styles.meta}>
                      {CATEGORY_LABELS[row.category]} · {formatThaiDateTime(row.createdAt)}
                    </span>
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}

        <PaginationLinks
          page={page}
          totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))}
          buildHref={(next) => pageHref("/notifications", params, next)}
        />
      </SectionCard>
    </>
  );
}
