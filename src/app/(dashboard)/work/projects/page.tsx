import type { Metadata } from "next";
import { FilterSelect, ListFilterForm } from "@/components/common/ListFilterForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDate } from "@/lib/datetime/format";
import { pageHref, singleValues } from "@/lib/http/list-params";
import { listDepartmentOptions } from "@/modules/organization/department-service";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import { can } from "@/modules/work-management/access";
import { toOptions } from "@/components/common/field-utils";
import { ProjectTable } from "@/modules/work-management/components/work-tables";
import { PROJECT_STATUS_LABELS } from "@/modules/work-management/labels";
import { requireWorkPage } from "@/modules/work-management/page-access";
import { queryProjects } from "@/modules/work-management/project-service";
import { projectListQuerySchema } from "@/modules/work-management/schemas";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "โครงการ" };

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, context } = await requireWorkPage("work.projects.read", "/work/projects");
  const params = await searchParams;
  const query = projectListQuerySchema.parse(singleValues(params));
  const [result, departments] = await Promise.all([
    queryProjects(context, query),
    resolveScopeContext(access).then(listDepartmentOptions),
  ]);

  return (
    <>
      <PageHeader
        title="โครงการ"
        description="โครงการและความคืบหน้าที่คำนวณจากงานในโครงการ"
        extra={
          can(context, "work.projects.manage") ? (
            <LinkButton href="/work/projects/new" type="primary">
              สร้างโครงการ
            </LinkButton>
          ) : null
        }
      />

      <SectionCard title={`โครงการทั้งหมด (${result.total})`}>
        <ListFilterForm
          action="/work/projects"
          search={query.q}
          searchPlaceholder="รหัสหรือชื่อโครงการ"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "createdAt", label: "วันที่สร้าง" },
            { value: "code", label: "รหัส" },
            { value: "name", label: "ชื่อ" },
            { value: "endDate", label: "วันสิ้นสุด" },
          ]}
        >
          <FilterSelect
            name="status"
            label="สถานะ"
            value={query.status}
            options={[{ value: "ALL", label: "ทั้งหมด" }, ...toOptions(PROJECT_STATUS_LABELS)]}
          />
          <FilterSelect
            name="departmentId"
            label="หน่วยงาน"
            value={query.departmentId ?? ""}
            options={[
              { value: "", label: "ทั้งหมด" },
              ...departments.map((row) => ({ value: row.id, label: row.name })),
            ]}
          />
        </ListFilterForm>
        <ProjectTable
          sort={{ by: query.sort, order: query.order }}
          rows={result.rows.map(({ endDate, ...row }) => ({
            ...row,
            endLabel: endDate ? formatThaiDate(endDate) : null,
          }))}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/work/projects", params, page)}
        />
      </SectionCard>
    </>
  );
}
