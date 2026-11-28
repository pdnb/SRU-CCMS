import type { Metadata } from "next";
import { Button } from "antd";
import { PaginationLinks } from "@/components/common/Pagination";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { auditListQuerySchema } from "@/modules/identity/schemas";
import { listAuditLogs } from "@/modules/identity/audit-service";
import { AuditLogTable, type AuditLogTableRow } from "@/modules/identity/components/AuditLogTable";
import styles from "@/components/common/list-controls.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "บันทึกการตรวจสอบ",
};

interface AuditLogsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function pick(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export default async function AuditLogsPage({ searchParams }: AuditLogsPageProps) {
  await requirePagePermission("system.audit.read", "/system/audit-logs");
  const params = await searchParams;

  const parsed = auditListQuerySchema.safeParse({
    page: pick(params.page),
    pageSize: pick(params.pageSize),
    q: pick(params.q),
    action: pick(params.action),
  });

  const query = parsed.success ? parsed.data : { page: 1, pageSize: 20, q: "", action: undefined };

  const result = await listAuditLogs({
    page: query.page,
    pageSize: query.pageSize,
    q: query.q,
    action: query.action,
  });

  const rows: AuditLogTableRow[] = result.rows.map((entry) => ({
    id: entry.id,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    actorName: entry.actor
      ? (entry.actor.profile?.displayName ?? entry.actor.username ?? entry.actor.email)
      : null,
    ipAddress: entry.ipAddress,
    createdAt: formatThaiDateTime(entry.createdAt),
    summary: summarize(entry),
  }));

  const buildHref = (page: number) => {
    const search = new URLSearchParams();
    search.set("page", String(page));
    if (query.q) search.set("q", query.q);
    if (query.action) search.set("action", query.action);
    return `/system/audit-logs?${search.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="บันทึกการตรวจสอบ"
        description="ประวัติการเปลี่ยนแปลงสำคัญของระบบ (Audit Log) — อ่านอย่างเดียว"
      />

      <SectionCard title={`บันทึกทั้งหมด (${result.total})`}>
        <form method="get" action="/system/audit-logs" className={styles.filterBar}>
          <div className={styles.filterField}>
            <label htmlFor="q" className={styles.filterLabel}>
              ค้นหา
            </label>
            <input
              id="q"
              name="q"
              className={styles.filterInput}
              defaultValue={query.q}
              placeholder="ผู้ดำเนินการ การกระทำ หรือเอนทิตี้"
            />
          </div>
          <div className={styles.filterField}>
            <label htmlFor="action" className={styles.filterLabel}>
              การกระทำ
            </label>
            <input
              id="action"
              name="action"
              className={styles.filterInput}
              defaultValue={query.action}
              placeholder="เช่น user.created"
            />
          </div>
          <Button type="primary" htmlType="submit">
            ค้นหา
          </Button>
        </form>

        <AuditLogTable rows={rows} />
        <PaginationLinks page={result.page} totalPages={result.totalPages} buildHref={buildHref} />
      </SectionCard>
    </>
  );
}

function summarize(entry: {
  entityType: string;
  entityId: string | null;
  changes: unknown;
}): string {
  const changes = entry.changes;
  const parts: string[] = [];

  if (changes && typeof changes === "object" && !Array.isArray(changes)) {
    for (const [key, value] of Object.entries(changes as Record<string, unknown>)) {
      parts.push(`${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`);
    }
  }

  const suffix = parts.length > 0 ? ` (${parts.join(", ")})` : "";
  return `${entry.entityType}${entry.entityId ? ` #${entry.entityId.slice(0, 8)}` : ""}${suffix}`;
}
