import type { Metadata } from "next";
import { Button } from "antd";
import { PaginationLinks } from "@/components/common/Pagination";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { loginHistoryQuerySchema } from "@/modules/identity/schemas";
import { listLoginHistory } from "@/modules/identity/audit-service";
import {
  LoginHistoryTable,
  type LoginHistoryTableRow,
} from "@/modules/identity/components/LoginHistoryTable";
import styles from "@/components/common/list-controls.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ประวัติเข้าสู่ระบบ",
};

interface LoginHistoryPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function pick(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export default async function LoginHistoryPage({ searchParams }: LoginHistoryPageProps) {
  await requirePagePermission("system.login_history.read", "/system/login-history");
  const params = await searchParams;

  const parsed = loginHistoryQuerySchema.safeParse({
    page: pick(params.page),
    pageSize: pick(params.pageSize),
    q: pick(params.q),
    success: pick(params.success),
    provider: pick(params.provider),
  });

  const query = parsed.success
    ? parsed.data
    : { page: 1, pageSize: 20, q: "", success: "ALL" as const, provider: "ALL" as const };

  const result = await listLoginHistory({
    page: query.page,
    pageSize: query.pageSize,
    q: query.q,
    success: query.success,
    provider: query.provider,
  });

  const rows: LoginHistoryTableRow[] = result.rows.map((entry) => ({
    id: entry.id,
    userLabel: entry.user ? (entry.user.username ?? entry.user.email) : entry.usernameAttempted,
    provider: entry.provider,
    success: entry.success,
    failureReason: entry.failureReason,
    ipAddress: entry.ipAddress,
    createdAt: formatThaiDateTime(entry.createdAt),
  }));

  const buildHref = (page: number) => {
    const search = new URLSearchParams();
    search.set("page", String(page));
    if (query.q) search.set("q", query.q);
    if (query.success !== "ALL") search.set("success", query.success);
    if (query.provider !== "ALL") search.set("provider", query.provider);
    return `/system/login-history?${search.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="ประวัติเข้าสู่ระบบ"
        description="บันทึกการเข้าสู่ระบบทั้งสำเร็จและล้มเหลว — อ่านอย่างเดียว"
      />

      <SectionCard title={`รายการทั้งหมด (${result.total})`}>
        <form method="get" action="/system/login-history" className={styles.filterBar}>
          <div className={styles.filterField}>
            <label htmlFor="q" className={styles.filterLabel}>
              ค้นหา
            </label>
            <input
              id="q"
              name="q"
              className={styles.filterInput}
              defaultValue={query.q}
              placeholder="ผู้ใช้ อีเมล หรือ IP"
            />
          </div>
          <div className={styles.filterField}>
            <label htmlFor="success" className={styles.filterLabel}>
              ผลลัพธ์
            </label>
            <select
              id="success"
              name="success"
              className={styles.select}
              defaultValue={query.success}
            >
              <option value="ALL">ทั้งหมด</option>
              <option value="SUCCESS">สำเร็จ</option>
              <option value="FAILED">ล้มเหลว</option>
            </select>
          </div>
          <div className={styles.filterField}>
            <label htmlFor="provider" className={styles.filterLabel}>
              ช่องทาง
            </label>
            <select
              id="provider"
              name="provider"
              className={styles.select}
              defaultValue={query.provider}
            >
              <option value="ALL">ทั้งหมด</option>
              <option value="credentials">Credentials</option>
              <option value="google">Google</option>
            </select>
          </div>
          <Button type="primary" htmlType="submit">
            ค้นหา
          </Button>
        </form>

        <LoginHistoryTable rows={rows} />
        <PaginationLinks page={result.page} totalPages={result.totalPages} buildHref={buildHref} />
      </SectionCard>
    </>
  );
}
