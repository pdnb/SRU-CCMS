import type { Metadata } from "next";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import { listDepartmentOptions } from "@/modules/organization/department-service";
import { DepartmentForm } from "@/modules/organization/components/org-forms";
import { createDepartmentAction } from "@/modules/organization/actions/department-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "สร้างหน่วยงาน",
};

export default async function NewDepartmentPage() {
  const access = await requirePagePermission(
    "organization.departments.create",
    "/organization/departments/new",
  );
  const scope = await resolveScopeContext(access);
  const departments = await listDepartmentOptions(scope);

  return (
    <>
      <PageHeader
        title="สร้างหน่วยงาน"
        description="เพิ่มหน่วยงานใหม่ในโครงสร้างองค์กร"
        extra={
          <LinkButton href="/organization/departments" back>
            กลับรายการหน่วยงาน
          </LinkButton>
        }
      />
      <SectionCard>
        <DepartmentForm action={createDepartmentAction} departments={departments} />
      </SectionCard>
    </>
  );
}
