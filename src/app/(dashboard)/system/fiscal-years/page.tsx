import { ActionPanel } from "@/components/common/ActionPanel";
import { DataTable } from "@/components/common/DataTable";
import type { Metadata } from "next";
import { Alert, Space } from "antd";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDate } from "@/lib/datetime/format";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { fiscalYearLabel } from "@/modules/system/fiscal-year";
import { listFiscalYears } from "@/modules/system/fiscal-year-service";
import { FiscalYearCreateForm } from "@/modules/system/components/system-forms";
import { ConfirmActionForm } from "@/components/common/ConfirmActionForm";
import {
  setCurrentFiscalYearAction,
  setFiscalYearClosedAction,
} from "@/modules/system/actions/fiscal-year-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ปีงบประมาณ",
};

export default async function FiscalYearsPage() {
  const access = await requirePagePermission("system.fiscal_years.read", "/system/fiscal-years");
  const fiscalYears = await listFiscalYears();
  const canManage = hasPermission(access.permissions, "system.fiscal_years.manage");

  return (
    <>
      <PageHeader
        title="ปีงบประมาณ"
        description="กำหนดปีงบประมาณไทย (1 ตุลาคม – 30 กันยายน) และปีปัจจุบัน"
        extra={
          canManage ? (
            <ActionPanel label="เพิ่มปีงบประมาณ" title="เพิ่มปีงบประมาณใหม่" type="primary" kind="dialog">
              <FiscalYearCreateForm />
            </ActionPanel>
          ) : null
        }
      />

      <SectionCard title={`ปีงบประมาณทั้งหมด (${fiscalYears.length})`}>
        <DataTable
          minWidth={720}
          emptyText="ยังไม่มีปีงบประมาณ"
          columns={[
            { key: "year", title: "ปีงบประมาณ" },
            { key: "dates", title: "ช่วงวันที่", width: 260 },
            { key: "status", title: "สถานะ", width: 160 },
            ...(canManage ? [{ key: "manage", title: "จัดการ", width: 220 }] : []),
          ]}
          rows={fiscalYears.map((fiscalYear) => ({
            key: fiscalYear.id,
            cells: {
              year: fiscalYearLabel(fiscalYear.year),
              dates: `${formatThaiDate(fiscalYear.startDate)} – ${formatThaiDate(fiscalYear.endDate)}`,
              status: {
                tags: [
                  ...(fiscalYear.isCurrent ? [{ label: "ปัจจุบัน", color: "green" }] : []),
                  fiscalYear.isClosed ? { label: "ปิดแล้ว" } : { label: "เปิด", color: "blue" },
                ],
              },
              manage: canManage
                ? {
                    node: (
                      <Space size={8} wrap>
                        {!fiscalYear.isCurrent && !fiscalYear.isClosed ? (
                          <ConfirmActionForm
                            action={setCurrentFiscalYearAction}
                            confirmText="กำหนดปีงบประมาณนี้เป็นปีปัจจุบัน?"
                            fields={{ fiscalYearId: fiscalYear.id }}
                            label="ตั้งเป็นปัจจุบัน"
                            size="small"
                          />
                        ) : null}
                        <ConfirmActionForm
                          action={setFiscalYearClosedAction}
                          confirmText={
                            fiscalYear.isClosed ? "ยืนยันเปิดปีงบประมาณนี้ใหม่?" : "ยืนยันปิดปีงบประมาณนี้?"
                          }
                          fields={{
                            fiscalYearId: fiscalYear.id,
                            isClosed: fiscalYear.isClosed ? "false" : "true",
                          }}
                          label={fiscalYear.isClosed ? "เปิดใหม่" : "ปิดปี"}
                          size="small"
                          danger={!fiscalYear.isClosed}
                        />
                      </Space>
                    ),
                  }
                : null,
            },
          }))}
        />
      </SectionCard>

      {!canManage ? (
        <Alert type="info" showIcon style={{ marginTop: 16 }} title="คุณมีสิทธิ์อ่านข้อมูลปีงบประมาณเท่านั้น" />
      ) : null}
    </>
  );
}
