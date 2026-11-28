import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "antd";
import { PaginationLinks } from "@/components/common/Pagination";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { isLockActive } from "@/modules/identity/auth-policy";
import { hasPermission } from "@/modules/identity/permissions";
import { userListQuerySchema } from "@/modules/identity/schemas";
import { listUsers } from "@/modules/identity/user-service";
import { listRoleOptions } from "@/modules/identity/role-service";
import { UserTable, type UserTableRow } from "@/modules/identity/components/UserTable";
import styles from "@/components/common/list-controls.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ผู้ใช้งานและสิทธิ์",
};

interface UsersPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function pick(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export default async function UsersPage({ searchParams }: UsersPageProps) {
  const access = await requirePagePermission("system.users.read", "/system/users");
  const params = await searchParams;

  const parsed = userListQuerySchema.safeParse({
    page: pick(params.page),
    pageSize: pick(params.pageSize),
    q: pick(params.q),
    status: pick(params.status),
    roleCode: pick(params.roleCode),
  });

  const query = parsed.success
    ? parsed.data
    : { page: 1, pageSize: 20, q: "", status: "ALL" as const, roleCode: undefined };
  const [result, roles] = await Promise.all([listUsers(query), listRoleOptions()]);

  const rows: UserTableRow[] = result.rows.map((user) => ({
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    status: user.status,
    roles: user.roles.map((role) => ({ code: role.code, name: role.name })),
    lastLoginAt: user.lastLoginAt ? formatThaiDateTime(user.lastLoginAt) : null,
    locked: isLockActive(user.lockedUntil),
  }));

  const buildHref = (page: number) => {
    const search = new URLSearchParams();
    search.set("page", String(page));
    if (query.q) search.set("q", query.q);
    if (query.status !== "ALL") search.set("status", query.status);
    if (query.roleCode) search.set("roleCode", query.roleCode);
    return `/system/users?${search.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="ผู้ใช้งานและสิทธิ์"
        description="จัดการบัญชีผู้ใช้ สถานะ และการกำหนดบทบาท"
        extra={
          hasPermission(access.permissions, "system.users.create") ? (
            <Link href="/system/users/new">
              <Button type="primary">สร้างผู้ใช้</Button>
            </Link>
          ) : null
        }
      />

      <SectionCard title={`รายการผู้ใช้ (${result.total})`}>
        <form method="get" action="/system/users" className={styles.filterBar}>
          <div className={styles.filterField}>
            <label htmlFor="q" className={styles.filterLabel}>
              ค้นหา
            </label>
            <input
              id="q"
              name="q"
              className={styles.filterInput}
              defaultValue={query.q}
              placeholder="ชื่อ ชื่อผู้ใช้ หรืออีเมล"
            />
          </div>
          <div className={styles.filterField}>
            <label htmlFor="status" className={styles.filterLabel}>
              สถานะ
            </label>
            <select id="status" name="status" className={styles.select} defaultValue={query.status}>
              <option value="ALL">ทั้งหมด</option>
              <option value="ACTIVE">ใช้งาน</option>
              <option value="INACTIVE">ปิดใช้งาน</option>
              <option value="LOCKED">ถูกล็อก</option>
            </select>
          </div>
          <div className={styles.filterField}>
            <label htmlFor="roleCode" className={styles.filterLabel}>
              บทบาท
            </label>
            <select
              id="roleCode"
              name="roleCode"
              className={styles.select}
              defaultValue={query.roleCode ?? ""}
            >
              <option value="">ทั้งหมด</option>
              {roles.map((role) => (
                <option key={role.id} value={role.code}>
                  {role.name}
                </option>
              ))}
            </select>
          </div>
          <Button type="primary" htmlType="submit">
            ค้นหา
          </Button>
        </form>

        <UserTable rows={rows} />
        <PaginationLinks page={result.page} totalPages={result.totalPages} buildHref={buildHref} />
      </SectionCard>
    </>
  );
}
