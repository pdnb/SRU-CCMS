import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "antd";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { listRoles } from "@/modules/identity/role-service";
import { RoleTable } from "@/modules/identity/components/RoleTable";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "บทบาทและสิทธิ์",
};

export default async function RolesPage() {
  const access = await requirePagePermission("system.roles.read", "/system/roles");
  const roles = await listRoles();

  return (
    <>
      <PageHeader
        title="บทบาทและสิทธิ์"
        description="จัดการบทบาทและการอนุญาตของระบบ"
        extra={
          hasPermission(access.permissions, "system.roles.create") ? (
            <Link href="/system/roles/new">
              <Button type="primary">สร้างบทบาท</Button>
            </Link>
          ) : null
        }
      />
      <SectionCard title={`บทบาททั้งหมด (${roles.length})`}>
        <RoleTable rows={roles} />
      </SectionCard>
    </>
  );
}
