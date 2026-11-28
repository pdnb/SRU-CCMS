import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "antd";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { listPermissions } from "@/modules/identity/role-service";
import { RoleCreateForm } from "@/modules/identity/components/role-forms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "สร้างบทบาท",
};

export default async function NewRolePage() {
  await requirePagePermission("system.roles.create", "/system/roles/new");
  const permissions = await listPermissions();

  return (
    <>
      <PageHeader
        title="สร้างบทบาท"
        description="กำหนดบทบาทใหม่และเลือกสิทธิ์ที่บทบาทนั้นจะได้รับ"
        extra={
          <Link href="/system/roles">
            <Button>กลับรายการบทบาท</Button>
          </Link>
        }
      />
      <SectionCard>
        <RoleCreateForm
          permissions={permissions.map((permission) => ({
            id: permission.id,
            code: permission.code,
            name: permission.name,
            module: permission.module,
            action: permission.action,
          }))}
        />
      </SectionCard>
    </>
  );
}
