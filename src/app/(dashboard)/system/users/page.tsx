import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "antd";
import { FilterBar, FilterInput, FilterSelect } from "@/components/common/ListFilterForm";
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
        <FilterBar action="/system/users">
          <FilterInput name="q" label="ค้นหา" value={query.q} placeholder="ชื่อ ชื่อผู้ใช้ หรืออีเมล" />
          <FilterSelect
            name="status"
            label="สถานะ"
            value={query.status}
            options={[
              { value: "ALL", label: "ทั้งหมด" },
              { value: "ACTIVE", label: "ใช้งาน" },
              { value: "INACTIVE", label: "ปิดใช้งาน" },
              { value: "LOCKED", label: "ถูกล็อก" },
            ]}
          />
          <FilterSelect
            name="roleCode"
            label="บทบาท"
            value={query.roleCode ?? ""}
            options={[
              { value: "", label: "ทั้งหมด" },
              ...roles.map((role) => ({ value: role.code, label: role.name })),
            ]}
          />
        </FilterBar>

        <UserTable rows={rows} />
        <PaginationLinks page={result.page} totalPages={result.totalPages} buildHref={buildHref} />
      </SectionCard>
    </>
  );
}
