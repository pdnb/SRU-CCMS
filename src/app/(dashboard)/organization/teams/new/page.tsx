import type { Metadata } from "next";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import { listDepartmentOptions } from "@/modules/organization/department-service";
import { TeamForm } from "@/modules/organization/components/org-forms";
import { createTeamAction } from "@/modules/organization/actions/team-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "สร้างทีมงาน",
};

export default async function NewTeamPage() {
  const access = await requirePagePermission(
    "organization.teams.create",
    "/organization/teams/new",
  );
  const scope = await resolveScopeContext(access);
  const departments = await listDepartmentOptions(scope);

  return (
    <>
      <PageHeader
        title="สร้างทีมงาน"
        description="สร้างทีมภายใต้หน่วยงานที่กำหนด"
        extra={
          <LinkButton href="/organization/teams" back>
            กลับรายการทีมงาน
          </LinkButton>
        }
      />
      <SectionCard>
        <TeamForm action={createTeamAction} departments={departments} />
      </SectionCard>
    </>
  );
}
