import { Button, Space } from "antd";
import type { ReportKey } from "@/modules/reporting/definitions";
import { exportHref } from "@/modules/reporting/links";
import type { ReportFilters } from "@/modules/reporting/schemas";

/** Plain links: the browser downloads from the authorized export route. */
export function ExportButtons({
  reportKey,
  filters,
}: {
  reportKey: ReportKey;
  filters: ReportFilters;
}) {
  return (
    <Space wrap>
      <Button href={exportHref(reportKey, "xlsx", filters)}>ดาวน์โหลด Excel</Button>
      <Button href={exportHref(reportKey, "pdf", filters)}>ดาวน์โหลด PDF</Button>
    </Space>
  );
}
