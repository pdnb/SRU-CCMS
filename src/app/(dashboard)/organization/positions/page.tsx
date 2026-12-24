import type { Metadata } from "next";
import { Alert } from "antd";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { ListFilterForm, FilterSelect } from "@/components/common/ListFilterForm";
import { PaginationLinks } from "@/components/common/Pagination";
import { pageHref, singleValues } from "@/lib/http/list-params";
import { queryPositions } from "@/modules/organization/position-service";
import { positionListQuerySchema } from "@/modules/organization/schemas";
import { PositionTable } from "@/modules/organization/components/org-tables";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ตำแหน่งงาน",
};

interface PositionsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PositionsPage({ searchParams }: PositionsPageProps) {
  const access = await requirePagePermission(
    "organization.positions.read",
    "/organization/positions",
  );
  const params = await searchParams;
  const query = positionListQuerySchema.parse(singleValues(params));
  const result = await queryPositions(query);

  return (
    <>
      <PageHeader
        title="ตำแหน่งงาน"
        description="กำหนดตำแหน่งที่ใช้ในโครงสร้างบุคลากร"
        extra={
          hasPermission(access.permissions, "organization.positions.create") ? (
            <LinkButton href="/organization/positions/new" type="primary">
              สร้างตำแหน่ง
            </LinkButton>
          ) : null
        }
      />

      {params.deleted === "1" ? (
        <Alert type="success" showIcon title="ลบตำแหน่งเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <SectionCard title={`ตำแหน่งทั้งหมด (${result.total})`}>
        <ListFilterForm
          action="/organization/positions"
          search={query.q}
          searchPlaceholder="รหัสหรือชื่อตำแหน่ง"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "level", label: "ระดับ" },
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
        <PositionTable sort={{ by: query.sort, order: query.order }} rows={result.rows} />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/organization/positions", params, page)}
        />
      </SectionCard>
    </>
  );
}
