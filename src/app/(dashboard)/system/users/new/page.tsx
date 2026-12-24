import type { Metadata } from "next";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { listRoleOptions } from "@/modules/identity/role-service";
import { UserCreateForm } from "@/modules/identity/components/admin-forms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "สร้างผู้ใช้",
};

export default async function NewUserPage() {
  await requirePagePermission("system.users.create", "/system/users/new");
  const roles = await listRoleOptions();

  return (
    <>
      <PageHeader
        title="สร้างผู้ใช้"
        description="สร้างบัญชีผู้ใช้ใหม่พร้อมรหัสผ่านชั่วคราวและบทบาทเริ่มต้น"
        back={{ href: "/system/users", label: "กลับรายการผู้ใช้" }}
      />
      <SectionCard>
        <UserCreateForm roles={roles} />
      </SectionCard>
    </>
  );
}
