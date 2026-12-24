import type { Metadata } from "next";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import { listDepartmentOptions } from "@/modules/organization/department-service";
import { listPositionOptions } from "@/modules/organization/position-service";
import { listLinkableUsers } from "@/modules/organization/personnel-service";
import { PersonnelCreateForm } from "@/modules/organization/components/personnel-forms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "เพิ่มบุคลากร",
};

export default async function NewPersonnelPage() {
  const access = await requirePagePermission(
    "organization.personnel.create",
    "/organization/personnel/new",
  );
  const scope = await resolveScopeContext(access);

  const [departments, positions, users] = await Promise.all([
    listDepartmentOptions(scope),
    listPositionOptions(),
    scope.scope === "ALL" ? listLinkableUsers() : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader
        title="เพิ่มบุคลากร"
        description="สร้างทะเบียนบุคลากรและกำหนดหน่วยงาน/ตำแหน่งเริ่มต้น"
        extra={
          <LinkButton href="/organization/personnel" back>
            กลับทะเบียนบุคลากร
          </LinkButton>
        }
      />
      <SectionCard>
        <PersonnelCreateForm
          departments={departments.map((department) => ({
            id: department.id,
            label: `${department.name} (${department.code})`,
          }))}
          positions={positions.map((position) => ({
            id: position.id,
            label: `${position.name} (${position.code})`,
          }))}
          users={users}
        />
      </SectionCard>
    </>
  );
}
