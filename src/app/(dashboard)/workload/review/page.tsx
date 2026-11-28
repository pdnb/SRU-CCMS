import type { Metadata } from "next";
import { DataTable } from "@/components/common/DataTable";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { pageHref, singleValues, type SearchParams } from "@/lib/http/list-params";
import { RECORD_COLUMNS, toRecordRows } from "@/modules/personnel-workload/components/record-rows";
import { listReviewQueue } from "@/modules/personnel-workload/query-service";
import { recordListQuerySchema } from "@/modules/personnel-workload/schemas";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ตรวจรับภาระงาน" };

export default async function WorkloadReviewPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { context } = await requireWorkPage("workload.records.verify", "/workload/review");
  const params = await searchParams;
  const query = recordListQuerySchema.parse(singleValues(params));
  const result = await listReviewQueue(context, query);

  return (
    <>
      <PageHeader
        title="ตรวจรับภาระงาน"
        description="รายการที่รอคุณตรวจ เรียงจากรายการที่ส่งก่อน ไม่รวมบันทึกของคุณเอง"
      />
      <SectionCard title={`รอตรวจรับ (${result.total})`}>
        <DataTable
          minWidth={980}
          emptyText="ไม่มีรายการรอตรวจรับ"
          columns={RECORD_COLUMNS}
          rows={toRecordRows(result.rows)}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/workload/review", params, page)}
        />
      </SectionCard>
    </>
  );
}
