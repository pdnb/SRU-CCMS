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
import { queryDepartments } from "@/modules/organization/department-service";
import { canManagePersonnelRecords } from "@/modules/organization/scope";
import { departmentListQuerySchema } from "@/modules/organization/schemas";
import { DepartmentTable } from "@/modules/organization/components/org-tables";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "โครงสร้างหน่วยงาน",
};

interface DepartmentsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function DepartmentsPage({ searchParams }: DepartmentsPageProps) {
  const access = await requirePagePermission(
    "organization.departments.read",
    "/organization/departments",
  );
  const scope = await resolveScopeContext(access);
  const params = await searchParams;
  const query = departmentListQuerySchema.parse(singleValues(params));
  const result = await queryDepartments(scope, query);

  return (
    <>
      <PageHeader
        title="โครงสร้างหน่วยงาน"
        description="จัดการลำดับชั้นของหน่วยงานภายในศูนย์คอมพิวเตอร์"
        extra={
          hasPermission(access.permissions, "organization.departments.create") &&
          canManagePersonnelRecords(scope) ? (
            <LinkButton href="/organization/departments/new" type="primary">
              สร้างหน่วยงาน
            </LinkButton>
          ) : null
        }
      />

      {params.deleted === "1" ? (
        <Alert type="success" showIcon title="ลบหน่วยงานเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <SectionCard title={`หน่วยงานทั้งหมด (${result.total})`}>
        <ListFilterForm
          action="/organization/departments"
          search={query.q}
          searchPlaceholder="รหัส ชื่อ หรือชื่อย่อ"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "tree", label: "โครงสร้างองค์กร" },
            { value: "code", label: "รหัส" },
            { value: "name", label: "ชื่อ" },
          ]}
        >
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
        <DepartmentTable
          sort={{ by: query.sort, order: query.order }}
          rows={result.rows.map((row) => ({
            id: row.id,
            code: row.code,
            name: row.name,
            shortName: row.shortName,
            path: row.path,
            // Indentation only makes sense while the rows are in tree order.
            depth: query.sort === "tree" && !query.q ? row.depth : 0,
            teamCount: row.teamCount,
            personnelCount: row.personnelCount,
            isActive: row.isActive,
          }))}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/organization/departments", params, page)}
        />
      </SectionCard>
    </>
  );
}
