import type { Metadata } from "next";
import { LinkButton } from "@/components/common/LinkButton";
import { PaginationLinks } from "@/components/common/Pagination";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import { personnelListQuerySchema } from "@/modules/organization/schemas";
import { listPersonnel } from "@/modules/organization/personnel-service";
import { listDepartmentOptions } from "@/modules/organization/department-service";
import { listTeamOptions } from "@/modules/organization/team-service";
import { PersonnelTable } from "@/modules/organization/components/org-tables";
import { ListFilterForm, FilterSelect } from "@/components/common/ListFilterForm";
import { pageHref, singleValues } from "@/lib/http/list-params";
import { canManagePersonnelRecords } from "@/modules/organization/scope";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ทะเบียนบุคลากร",
};

interface PersonnelPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PersonnelPage({ searchParams }: PersonnelPageProps) {
  const access = await requirePagePermission(
    "organization.personnel.read",
    "/organization/personnel",
  );
  const scope = await resolveScopeContext(access);
  const params = await searchParams;

  const query = personnelListQuerySchema.parse(singleValues(params));

  const [result, departments, teams] = await Promise.all([
    listPersonnel(scope, query),
    listDepartmentOptions(scope),
    listTeamOptions(scope),
  ]);

  return (
    <>
      <PageHeader
        title="ทะเบียนบุคลากร"
        description="ข้อมูลบุคลากร การดำรงตำแหน่ง และการเชื่อมบัญชีผู้ใช้"
        extra={
          hasPermission(access.permissions, "organization.personnel.create") &&
          canManagePersonnelRecords(scope) ? (
            <LinkButton href="/organization/personnel/new" type="primary">
              เพิ่มบุคลากร
            </LinkButton>
          ) : null
        }
      />

      <SectionCard title={`บุคลากรทั้งหมด (${result.total})`}>
        <ListFilterForm
          action="/organization/personnel"
          search={query.q}
          searchPlaceholder="ชื่อ รหัสบุคลากร หรืออีเมล"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "name", label: "ชื่อ" },
            { value: "code", label: "รหัสบุคลากร" },
          ]}
        >
          <FilterSelect
            name="departmentId"
            label="หน่วยงาน"
            value={query.departmentId ?? ""}
            options={[
              { value: "", label: "ทั้งหมด" },
              ...departments.map((department) => ({
                value: department.id,
                label: department.name,
              })),
            ]}
          />
          <FilterSelect
            name="teamId"
            label="ทีม"
            value={query.teamId ?? ""}
            options={[
              { value: "", label: "ทั้งหมด" },
              ...teams.map((team) => ({ value: team.id, label: team.name })),
            ]}
          />
          <FilterSelect
            name="status"
            label="สถานะ"
            value={query.status}
            options={[
              { value: "ALL", label: "ทั้งหมด" },
              { value: "ACTIVE", label: "ปฏิบัติงาน" },
              { value: "INACTIVE", label: "ระงับ" },
              { value: "RETIRED", label: "พ้นสภาพ" },
            ]}
          />
        </ListFilterForm>

        <PersonnelTable sort={{ by: query.sort, order: query.order }} rows={result.rows} />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/organization/personnel", params, page)}
        />
      </SectionCard>
    </>
  );
}
