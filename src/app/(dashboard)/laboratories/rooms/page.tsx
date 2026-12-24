import type { Metadata } from "next";
import { DataTable } from "@/components/common/DataTable";
import { LinkButton } from "@/components/common/LinkButton";
import { toOptions } from "@/components/common/field-utils";
import { FilterSelect, ListFilterForm } from "@/components/common/ListFilterForm";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { LAB_STATUS_COLORS, LAB_STATUS_LABELS } from "@/modules/laboratory/labels";
import { queryLaboratories } from "@/modules/laboratory/lab-query-service";
import { labListQuerySchema } from "@/modules/laboratory/schemas";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { can } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ห้องปฏิบัติการ" };

export default async function LaboratoriesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage("labs.rooms.read", "/laboratories/rooms");
  const params = await searchParams;
  const query = labListQuerySchema.parse(singleValues(params));
  const [result, departments] = await Promise.all([
    queryLaboratories(context, query),
    allDepartmentOptions(),
  ]);

  return (
    <>
      <PageHeader
        title="ห้องปฏิบัติการ"
        description="ทะเบียนห้อง เครื่องคอมพิวเตอร์ การตรวจห้อง และการใช้งาน"
        extra={
          can(context, "labs.rooms.manage") ? (
            <LinkButton href="/laboratories/rooms/new" type="primary">
              เพิ่มห้อง
            </LinkButton>
          ) : null
        }
      />
      <SectionCard title={`ห้องปฏิบัติการ (${result.total})`}>
        <ListFilterForm
          action="/laboratories/rooms"
          search={query.q}
          searchPlaceholder="รหัส ชื่อ หรืออาคาร"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "code", label: "รหัสห้อง" },
            { value: "name", label: "ชื่อ" },
            { value: "capacity", label: "จำนวนที่นั่ง" },
          ]}
        >
          <FilterSelect
            name="status"
            label="สถานะ"
            value={query.status}
            options={[{ value: "ALL", label: "ทั้งหมด" }, ...toOptions(LAB_STATUS_LABELS)]}
          />
          <FilterSelect
            name="departmentId"
            label="หน่วยงาน"
            value={query.departmentId ?? ""}
            options={[{ value: "", label: "ทั้งหมด" }, ...departments]}
          />
        </ListFilterForm>
        <DataTable
          sort={{ by: query.sort, order: query.order }}
          sortable={{ name: "name", capacity: "capacity" }}
          emptyText="ไม่พบห้องปฏิบัติการ"
          columns={[
            { key: "name", title: "ห้อง" },
            { key: "place", title: "ที่ตั้ง", width: 200 },
            { key: "caretaker", title: "ผู้ดูแล", width: 160 },
            { key: "capacity", title: "ที่นั่ง", width: 80, align: "right" },
            { key: "devices", title: "เครื่อง", width: 80, align: "right" },
            { key: "status", title: "สถานะ", width: 130 },
          ]}
          rows={result.rows.map((lab) => ({
            key: lab.id,
            cells: {
              name: {
                text: lab.name,
                href: `/laboratories/rooms/${lab.id}`,
                sub: `${lab.code} · ${lab.department.name}`,
              },
              place: [
                lab.location.building,
                lab.location.floor ? `ชั้น ${lab.location.floor}` : null,
                lab.location.room ? `ห้อง ${lab.location.room}` : null,
              ]
                .filter(Boolean)
                .join(" "),
              caretaker: lab.caretaker?.displayName ?? null,
              capacity: lab.capacity,
              devices: lab._count.devices,
              status: {
                tags: [
                  { label: LAB_STATUS_LABELS[lab.status], color: LAB_STATUS_COLORS[lab.status] },
                ],
              },
            },
          }))}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/laboratories/rooms", params, page)}
        />
      </SectionCard>
    </>
  );
}
