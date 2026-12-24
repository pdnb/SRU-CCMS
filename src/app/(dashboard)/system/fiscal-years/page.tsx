import type { Metadata } from "next";
import { Alert, Space, Tag } from "antd";
import { Text } from "@/components/common/antd";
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
import styles from "@/components/common/records.module.css";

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
      />

      {canManage ? (
        <div style={{ marginBottom: 16 }}>
          <SectionCard title="เพิ่มปีงบประมาณ">
            <FiscalYearCreateForm />
          </SectionCard>
        </div>
      ) : null}

      <SectionCard title={`ปีงบประมาณทั้งหมด (${fiscalYears.length})`}>
        {fiscalYears.length === 0 ? (
          <Text type="secondary">ยังไม่มีปีงบประมาณ</Text>
        ) : (
          <div
            className={styles.tableScroll}
            tabIndex={0}
            role="group"
            aria-label="ตารางข้อมูล เลื่อนแนวนอนได้"
          >
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>ปีงบประมาณ</th>
                  <th>ช่วงวันที่</th>
                  <th>สถานะ</th>
                  {canManage ? <th>จัดการ</th> : null}
                </tr>
              </thead>
              <tbody>
                {fiscalYears.map((fiscalYear) => (
                  <tr key={fiscalYear.id}>
                    <td>{fiscalYearLabel(fiscalYear.year)}</td>
                    <td>
                      {formatThaiDate(fiscalYear.startDate)} – {formatThaiDate(fiscalYear.endDate)}
                    </td>
                    <td>
                      <Space size={4} wrap>
                        {fiscalYear.isCurrent ? <Tag color="green">ปัจจุบัน</Tag> : null}
                        {fiscalYear.isClosed ? <Tag>ปิดแล้ว</Tag> : <Tag color="blue">เปิด</Tag>}
                      </Space>
                    </td>
                    {canManage ? (
                      <td>
                        <Space size={4} wrap>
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
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {!canManage ? (
        <Alert type="info" showIcon style={{ marginTop: 16 }} title="คุณมีสิทธิ์อ่านข้อมูลปีงบประมาณเท่านั้น" />
      ) : null}
    </>
  );
}
