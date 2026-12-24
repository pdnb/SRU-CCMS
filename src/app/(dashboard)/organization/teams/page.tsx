import type { Metadata } from "next";
import { Alert } from "antd";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import { ListFilterForm, FilterSelect } from "@/components/common/ListFilterForm";
import { PaginationLinks } from "@/components/common/Pagination";
import { pageHref, singleValues } from "@/lib/http/list-params";
import { listDepartmentOptions } from "@/modules/organization/department-service";
import { canManagePersonnelRecords } from "@/modules/organization/scope";
import { teamListQuerySchema } from "@/modules/organization/schemas";
import { queryTeams } from "@/modules/organization/team-service";
import { TeamTable } from "@/modules/organization/components/org-tables";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ทีมงาน",
};

interface TeamsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function TeamsPage({ searchParams }: TeamsPageProps) {
  const access = await requirePagePermission("organization.teams.read", "/organization/teams");
  const scope = await resolveScopeContext(access);
  const params = await searchParams;
  const query = teamListQuerySchema.parse(singleValues(params));
  const [result, departments] = await Promise.all([
    queryTeams(scope, query),
    listDepartmentOptions(scope),
  ]);

  return (
    <>
      <PageHeader
        title="ทีมงาน"
        description="จัดการทีมงานและสมาชิกภายใต้หน่วยงาน"
        extra={
          hasPermission(access.permissions, "organization.teams.create") &&
          canManagePersonnelRecords(scope) ? (
            <LinkButton href="/organization/teams/new" type="primary">
              สร้างทีมงาน
            </LinkButton>
          ) : null
        }
      />

      {params.deleted === "1" ? (
        <Alert type="success" showIcon title="ลบทีมงานเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <SectionCard title={`ทีมงานทั้งหมด (${result.total})`}>
        <ListFilterForm
          action="/organization/teams"
          search={query.q}
          searchPlaceholder="รหัสหรือชื่อทีม"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "name", label: "ชื่อ" },
            { value: "code", label: "รหัส" },
            { value: "department", label: "หน่วยงาน" },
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
            name="status"
            label="สถานะ"
            value={query.status}
            options={[
              { value: "ALL", label: "ทั้งหมด" },
              { value: "ACTIVE", label: "ใช้งาน" },
              { value: "INACTIVE", label: "ปิดใช้งาน" },
            ]}
          />
        </ListFilterForm>
        <TeamTable sort={{ by: query.sort, order: query.order }} rows={result.rows} />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/organization/teams", params, page)}
        />
      </SectionCard>
    </>
  );
}
