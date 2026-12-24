import type { Metadata } from "next";
import Link from "next/link";
import { Col, Descriptions, Row, Space, Tag } from "antd";
import { MaintenanceClosure } from "@/components/common/MaintenanceClosure";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { RecordList } from "@/components/common/RecordList";
import { SectionCard } from "@/components/common/SectionCard";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import {
  cancelAssetMaintenanceAction,
  completeAssetMaintenanceAction,
} from "@/modules/asset-management/actions/asset-actions";
import { getAssetDetail } from "@/modules/asset-management/asset-query-service";
import { AssetActions } from "@/modules/asset-management/components/AssetActions";
import {
  ASSET_STATUS_COLORS,
  ASSET_STATUS_LABELS,
  MAINTENANCE_STATUS_LABELS,
  MAINTENANCE_TYPE_LABELS,
} from "@/modules/asset-management/labels";
import { listAssetCategories } from "@/modules/asset-management/reference-service";
import { TICKET_STATUS_LABELS } from "@/modules/helpdesk/labels";
import {
  departmentOptions,
  locationOptions,
  personnelOptions,
} from "@/modules/service-shared/form-options";
import { bahtText, dateText } from "@/modules/service-shared/present";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายละเอียดทรัพย์สิน" };

const move = (label: string, from: string | undefined, to: string | undefined) =>
  from === to ? null : `${label}: ${from ?? "—"} → ${to ?? "—"}`;

export default async function AssetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { context } = await requireWorkPage("assets.registry.read", "/assets/registry");
  const { id } = await params;
  const detail = await loadOrNotFound(id, () => getAssetDetail(id, context));
  const { asset, can } = detail;

  // Lists of people are only loaded for someone who can use them.
  const [categories, departments, locations, personnel] = await Promise.all([
    can.edit ? listAssetCategories(true) : [],
    can.transfer ? departmentOptions(context, "assets.registry.transfer") : [],
    can.transfer ? locationOptions() : [],
    can.transfer ? personnelOptions() : [],
  ]);

  const info = [
    { key: "category", label: "หมวดหมู่", children: asset.category.name },
    { key: "property", label: "หมายเลขครุภัณฑ์", children: asset.propertyNumber ?? "—" },
    {
      key: "maker",
      label: "ผู้ผลิต / รุ่น",
      children: [asset.manufacturer, asset.model].filter(Boolean).join(" ") || "—",
    },
    { key: "serial", label: "Serial number", children: asset.serialNumber ?? "—" },
    { key: "department", label: "หน่วยงานเจ้าของ", children: asset.department.name },
    { key: "location", label: "สถานที่", children: asset.location?.name ?? "—" },
    { key: "holder", label: "ผู้ถือครอง", children: asset.holder?.displayName ?? "—" },
    { key: "purchase", label: "วันที่จัดซื้อ", children: dateText(asset.purchaseDate) },
    { key: "price", label: "ราคา", children: bahtText(asset.purchasePrice?.toFixed(2)) },
    { key: "warranty", label: "รับประกันถึง", children: dateText(asset.warrantyEndDate) },
    {
      key: "lab",
      label: "ห้องปฏิบัติการ",
      children: detail.installedIn ? (
        <Link href={`/laboratories/rooms/${detail.installedIn.id}`}>{detail.installedIn.name}</Link>
      ) : (
        "—"
      ),
    },
    {
      key: "system",
      label: "ระบบโครงสร้างพื้นฐาน",
      children: asset.system ? `${asset.system.code} ${asset.system.name}` : "—",
    },
  ];

  return (
    <>
      <PageHeader
        title={asset.name}
        description={asset.assetCode}
        extra={
          <Space wrap>
            <Tag color={ASSET_STATUS_COLORS[asset.status]}>{ASSET_STATUS_LABELS[asset.status]}</Tag>
            <LinkButton href="/assets/registry" back>
              กลับทะเบียน
            </LinkButton>
          </Space>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <div className={styles.stack}>
            <SectionCard title="ข้อมูลทรัพย์สิน">
              <div className={styles.stack}>
                <Descriptions column={{ xs: 1, md: 2 }} size="small" items={info} />
                {asset.specification ? (
                  <div className={styles.preWrap}>{asset.specification}</div>
                ) : null}
                {asset.note ? <div className={styles.preWrap}>{asset.note}</div> : null}
              </div>
            </SectionCard>

            <SectionCard title="การดำเนินการ">
              <AssetActions
                detail={detail}
                options={{
                  categories: categories.map((row) => ({ value: row.id, label: row.name })),
                  departments,
                  locations,
                  personnel,
                }}
              />
            </SectionCard>

            <SectionCard title={`ประวัติซ่อมบำรุง (${detail.maintenance.length})`}>
              <RecordList
                entries={detail.maintenance.map((record) => ({
                  id: record.id,
                  title: (
                    <Space wrap size={4}>
                      <strong>{record.title}</strong>
                      <Tag>{MAINTENANCE_TYPE_LABELS[record.type]}</Tag>
                      <Tag>{MAINTENANCE_STATUS_LABELS[record.status]}</Tag>
                    </Space>
                  ),
                  by: [
                    `เปิดโดย ${record.byName}`,
                    record.closedByName ? `ปิดโดย ${record.closedByName}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  at: [
                    `เริ่ม ${dateText(record.startedOn)}`,
                    record.completedOn ? `เสร็จ ${dateText(record.completedOn)}` : null,
                  ]
                    .filter(Boolean)
                    .join(" "),
                  body: [
                    record.description,
                    record.vendor ? `ผู้ให้บริการ: ${record.vendor}` : null,
                    record.result ? `ผล: ${record.result}` : null,
                    record.cost ? `ค่าใช้จ่าย: ${bahtText(record.cost.toFixed(2))}` : null,
                    record.ticketNo ? `เรื่องแจ้ง: ${record.ticketNo}` : null,
                  ]
                    .filter(Boolean)
                    .join("\n"),
                  extra:
                    record.status === "OPEN" && can.maintain ? (
                      <MaintenanceClosure
                        recordId={record.id}
                        fields={{ assetId: asset.id }}
                        complete={completeAssetMaintenanceAction}
                        cancel={cancelAssetMaintenanceAction}
                        resultingStatuses={
                          record.outOfService
                            ? (["IN_USE", "IN_STOCK", "DAMAGED"] as const).map((status) => ({
                                value: status,
                                label: ASSET_STATUS_LABELS[status],
                              }))
                            : undefined
                        }
                      />
                    ) : null,
                }))}
              />
            </SectionCard>
          </div>
        </Col>

        <Col xs={24} xl={10}>
          <div className={styles.stack}>
            <SectionCard title="ประวัติการโอนย้ายและการถือครอง">
              <RecordList
                entries={detail.transfers.map((row) => ({
                  id: row.id,
                  title: <strong>{row.reason}</strong>,
                  by: row.byName,
                  at: row.createdAt,
                  body: [
                    move("หน่วยงาน", row.fromDepartment?.name, row.toDepartment.name),
                    move("สถานที่", row.fromLocation?.name, row.toLocation?.name),
                    move("ผู้ถือครอง", row.fromHolder?.displayName, row.toHolder?.displayName),
                  ]
                    .filter(Boolean)
                    .join("\n"),
                }))}
              />
            </SectionCard>
            <SectionCard title="ประวัติสถานะ">
              <RecordList
                entries={detail.statusHistory.map((row) => ({
                  id: row.id,
                  title: `${row.fromStatus ? `${ASSET_STATUS_LABELS[row.fromStatus]} → ` : ""}${ASSET_STATUS_LABELS[row.toStatus]}`,
                  by: row.byName,
                  at: row.createdAt,
                  body: row.reason,
                }))}
              />
            </SectionCard>
            <SectionCard title={`ประวัติการแจ้งปัญหา (${detail.tickets.length})`}>
              <RecordList
                entries={detail.tickets.map((ticket) => ({
                  id: ticket.id,
                  title: (
                    <Link href={`/helpdesk/tickets/${ticket.id}`}>
                      {ticket.ticketNo} {ticket.title}
                    </Link>
                  ),
                  by: TICKET_STATUS_LABELS[ticket.status],
                  at: ticket.createdAt,
                }))}
              />
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
