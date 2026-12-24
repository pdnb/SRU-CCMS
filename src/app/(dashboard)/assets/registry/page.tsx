import type { Metadata } from "next";
import { DataTable } from "@/components/common/DataTable";
import { LinkButton } from "@/components/common/LinkButton";
import { toOptions } from "@/components/common/field-utils";
import { FilterSelect, ListFilterForm } from "@/components/common/ListFilterForm";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { queryAssets } from "@/modules/asset-management/asset-query-service";
import { ASSET_STATUS_COLORS, ASSET_STATUS_LABELS } from "@/modules/asset-management/labels";
import {
  listAssetCategories,
  listAssetLocations,
} from "@/modules/asset-management/reference-service";
import { assetListQuerySchema } from "@/modules/asset-management/schemas";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { dateText } from "@/modules/service-shared/present";
import { can } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ทะเบียนทรัพย์สินไอที" };

const ANY = { value: "", label: "ทั้งหมด" };

export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage("assets.registry.read", "/assets/registry");
  const params = await searchParams;
  const query = assetListQuerySchema.parse(singleValues(params));
  const [result, categories, locations, departments] = await Promise.all([
    queryAssets(context, query),
    listAssetCategories(),
    listAssetLocations(),
    allDepartmentOptions(),
  ]);

  return (
    <>
      <PageHeader
        title="ทะเบียนทรัพย์สินไอที"
        description="ค้นหาและติดตามทรัพย์สินในขอบเขตของคุณ"
        extra={
          can(context, "assets.registry.manage") ? (
            <LinkButton href="/assets/registry/new" type="primary">
              ขึ้นทะเบียนทรัพย์สิน
            </LinkButton>
          ) : null
        }
      />
      <SectionCard title={`ทรัพย์สิน (${result.total})`}>
        <ListFilterForm
          action="/assets/registry"
          search={query.q}
          searchPlaceholder="รหัส ชื่อ ครุภัณฑ์ หรือ serial"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "createdAt", label: "วันที่ขึ้นทะเบียน" },
            { value: "assetCode", label: "รหัสทรัพย์สิน" },
            { value: "name", label: "ชื่อ" },
            { value: "warrantyEndDate", label: "สิ้นสุดรับประกัน" },
          ]}
        >
          <FilterSelect
            name="status"
            label="สถานะ"
            value={query.status}
            options={[{ value: "ALL", label: "ทั้งหมด" }, ...toOptions(ASSET_STATUS_LABELS)]}
          />
          <FilterSelect
            name="categoryId"
            label="หมวดหมู่"
            value={query.categoryId ?? ""}
            options={[ANY, ...categories.map((row) => ({ value: row.id, label: row.name }))]}
          />
          <FilterSelect
            name="departmentId"
            label="หน่วยงาน"
            value={query.departmentId ?? ""}
            options={[ANY, ...departments]}
          />
          <FilterSelect
            name="locationId"
            label="สถานที่"
            value={query.locationId ?? ""}
            options={[ANY, ...locations.map((row) => ({ value: row.id, label: row.name }))]}
          />
        </ListFilterForm>
        <DataTable
          sort={{ by: query.sort, order: query.order }}
          sortable={{ name: "name", warranty: "warrantyEndDate" }}
          minWidth={950}
          emptyText="ไม่พบทรัพย์สินตามเงื่อนไข"
          columns={[
            { key: "name", title: "ทรัพย์สิน" },
            { key: "custody", title: "หน่วยงาน / สถานที่", width: 220 },
            { key: "holder", title: "ผู้ถือครอง", width: 160 },
            { key: "warranty", title: "รับประกันถึง", width: 130 },
            { key: "status", title: "สถานะ", width: 180 },
          ]}
          rows={result.rows.map((asset) => ({
            key: asset.id,
            cells: {
              name: {
                text: asset.name,
                href: `/assets/registry/${asset.id}`,
                sub: [asset.assetCode, asset.category.name, asset.propertyNumber]
                  .filter(Boolean)
                  .join(" · "),
              },
              custody: { text: asset.department.name, sub: asset.location?.name },
              holder: asset.holder?.displayName ?? null,
              warranty: dateText(asset.warrantyEndDate),
              status: {
                tags: [
                  {
                    label: ASSET_STATUS_LABELS[asset.status],
                    color: ASSET_STATUS_COLORS[asset.status],
                  },
                ],
              },
            },
          }))}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/assets/registry", params, page)}
        />
      </SectionCard>
    </>
  );
}
