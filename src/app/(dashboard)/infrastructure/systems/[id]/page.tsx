import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import Link from "next/link";
import { Col, Descriptions, Row, Space, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { toOptions, withCurrent } from "@/components/common/field-utils";
import { SelectField, TextAreaField, TextField } from "@/components/common/fields";
import { MaintenanceClosure } from "@/components/common/MaintenanceClosure";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { RecordList } from "@/components/common/RecordList";
import { SectionCard } from "@/components/common/SectionCard";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import {
  MAINTENANCE_STATUS_LABELS,
  MAINTENANCE_TYPE_LABELS,
} from "@/modules/asset-management/labels";
import {
  cancelSystemMaintenanceAction,
  completeSystemMaintenanceAction,
  openSystemMaintenanceAction,
} from "@/modules/infrastructure/actions/infra-actions";
import { SystemForm } from "@/modules/infrastructure/components/SystemForm";
import { loadSystemFormOptions } from "@/modules/infrastructure/form-options-service";
import { getSystemDetail } from "@/modules/infrastructure/infra-query-service";
import {
  INCIDENT_STATUS_LABELS,
  SEVERITY_COLORS,
  SEVERITY_LABELS,
  SYSTEM_STATUS_COLORS,
  SYSTEM_STATUS_LABELS,
  SYSTEM_TYPE_LABELS,
} from "@/modules/infrastructure/labels";
import { bahtText, dateText } from "@/modules/service-shared/present";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายละเอียดระบบ" };

export default async function SystemDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { context } = await requireWorkPage(
    "infrastructure.systems.read",
    "/infrastructure/systems",
  );
  const { id } = await params;
  const detail = await loadOrNotFound(id, () => getSystemDetail(id, context));
  const { system, can } = detail;
  const options = can.manage ? await loadSystemFormOptions(context, system.id) : null;

  const info = [
    { key: "type", label: "ประเภท", children: SYSTEM_TYPE_LABELS[system.type] },
    { key: "department", label: "หน่วยงาน", children: system.department.name },
    { key: "owner", label: "ผู้รับผิดชอบ", children: system.owner?.displayName ?? "—" },
    { key: "location", label: "สถานที่", children: system.location?.name ?? "—" },
    { key: "hostname", label: "Hostname", children: system.hostname ?? "—" },
    { key: "os", label: "ระบบปฏิบัติการ", children: system.operatingSystem ?? "—" },
    {
      key: "maker",
      label: "ผู้ผลิต / รุ่น",
      children: [system.manufacturer, system.model].filter(Boolean).join(" ") || "—",
    },
    { key: "ssid", label: "SSID", children: system.ssid ?? "—" },
    {
      key: "url",
      label: "URL",
      children: system.serviceUrl ? (
        <a href={system.serviceUrl} target="_blank" rel="noopener noreferrer">
          {system.serviceUrl}
        </a>
      ) : (
        "—"
      ),
    },
    {
      key: "host",
      label: "ทำงานบนเครื่อง",
      children: system.host ? (
        <Link href={`/infrastructure/systems/${system.host.id}`}>
          {system.host.code} {system.host.name}
        </Link>
      ) : (
        "—"
      ),
    },
    {
      key: "asset",
      label: "ครุภัณฑ์",
      children: system.asset ? (
        detail.canOpenAsset ? (
          <Link href={`/assets/registry/${system.asset.id}`}>{system.asset.assetCode}</Link>
        ) : (
          system.asset.assetCode
        )
      ) : (
        "—"
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={system.name}
        description={system.code}
        status={
          <Space wrap size={4}>
            <Tag color={SYSTEM_STATUS_COLORS[system.status]}>
              {SYSTEM_STATUS_LABELS[system.status]}
            </Tag>
            <Tag color={SEVERITY_COLORS[system.criticality]}>
              ความสำคัญ{SEVERITY_LABELS[system.criticality]}
            </Tag>
          </Space>
        }
        back={{ href: "/infrastructure/systems", label: "กลับทะเบียน" }}
        extra={
          can.report ? (
            <LinkButton href={`/infrastructure/incidents/new?systemId=${system.id}`} type="primary">
              บันทึกเหตุขัดข้อง
            </LinkButton>
          ) : null
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <div className={styles.stack}>
            <SectionCard
              title="ข้อมูลระบบ"
              extra={
                options ? (
                  <ActionPanel label="แก้ไขข้อมูลและสถานะ" size="small">
                    <SystemForm
                      system={system}
                      options={{
                        ...options,
                        departments: withCurrent(options.departments, {
                          value: system.departmentId,
                          label: system.department.name,
                        }),
                        assets: withCurrent(
                          options.assets,
                          system.asset
                            ? { value: system.asset.id, label: system.asset.assetCode }
                            : null,
                        ),
                        personnel: withCurrent(
                          options.personnel,
                          system.ownerPersonnelId
                            ? { value: system.ownerPersonnelId, label: system.owner!.displayName }
                            : null,
                        ),
                        locations: withCurrent(
                          options.locations,
                          system.locationId
                            ? { value: system.locationId, label: system.location!.name }
                            : null,
                        ),
                        hosts: withCurrent(
                          options.hosts,
                          system.host ? { value: system.host.id, label: system.host.code } : null,
                        ),
                      }}
                    />
                  </ActionPanel>
                ) : null
              }
            >
              <div className={styles.stack}>
                <Descriptions column={{ xs: 1, md: 2 }} size="small" items={info} />
                {system.description ? (
                  <div className={styles.preWrap}>{system.description}</div>
                ) : null}
              </div>
            </SectionCard>

            <SectionCard
              title={`บันทึกการบำรุงรักษา (${detail.maintenance.length})`}
              extra={
                can.manage && system.status !== "RETIRED" ? (
                  <ActionPanel label="เปิดรายการบำรุงรักษา" size="small">
                    <ActionForm
                      action={openSystemMaintenanceAction}
                      fields={{ systemId: system.id }}
                      submitLabel="เปิดรายการ"
                      className={styles.form}
                      resetOnSuccess
                    >
                      <div className={styles.grid}>
                        <SelectField
                          id="work-type"
                          name="type"
                          label="ประเภท"
                          options={toOptions(MAINTENANCE_TYPE_LABELS)}
                          defaultValue="CORRECTIVE"
                        />
                        <TextField
                          id="work-start"
                          name="startedOn"
                          label="วันที่เริ่ม"
                          type="date"
                          required
                        />
                        <TextField id="work-title" name="title" label="หัวข้องาน" required />
                        <TextField id="work-vendor" name="vendor" label="ผู้ให้บริการภายนอก" />
                        <SelectField
                          id="work-incident"
                          name="incidentId"
                          label="เหตุขัดข้องที่เกี่ยวข้อง"
                          emptyLabel="ไม่ระบุ"
                          options={detail.incidents.map((row) => ({
                            value: row.id,
                            label: `${row.incidentNo} ${row.title}`,
                          }))}
                        />
                      </div>
                      <TextAreaField id="work-description" name="description" label="รายละเอียด" />
                    </ActionForm>
                  </ActionPanel>
                ) : null
              }
            >
              <div className={styles.stack}>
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
                    by: record.byName,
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
                      record.incident ? `เหตุขัดข้อง: ${record.incident.incidentNo}` : null,
                    ]
                      .filter(Boolean)
                      .join("\n"),
                    extra:
                      record.status === "OPEN" && can.manage ? (
                        <MaintenanceClosure
                          recordId={record.id}
                          fields={{ systemId: system.id }}
                          complete={completeSystemMaintenanceAction}
                          cancel={cancelSystemMaintenanceAction}
                        />
                      ) : null,
                  }))}
                />
              </div>
            </SectionCard>
          </div>
        </Col>

        <Col xs={24} xl={10}>
          <div className={styles.stack}>
            <SectionCard title={`หมายเลข IP ที่ใช้งาน (${system.addresses.length})`}>
              <RecordList
                emptyText="ไม่มีหมายเลข IP"
                entries={system.addresses.map((row) => ({
                  id: row.id,
                  title: <strong>{row.address}</strong>,
                  by: `${row.subnet.code} ${row.subnet.cidr}`,
                  body: [row.hostname, row.description].filter(Boolean).join(" · "),
                }))}
              />
            </SectionCard>
            {system.hosted.length > 0 ? (
              <SectionCard title="บริการที่ทำงานบนเครื่องนี้">
                <RecordList
                  entries={system.hosted.map((row) => ({
                    id: row.id,
                    title: (
                      <Link href={`/infrastructure/systems/${row.id}`}>
                        {row.code} {row.name}
                      </Link>
                    ),
                    by: SYSTEM_STATUS_LABELS[row.status],
                  }))}
                />
              </SectionCard>
            ) : null}
            <SectionCard title={`ประวัติเหตุขัดข้อง (${detail.incidents.length})`}>
              <RecordList
                entries={detail.incidents.map((row) => ({
                  id: row.id,
                  title: (
                    <Link href={`/infrastructure/incidents/${row.id}`}>
                      {row.incidentNo} {row.title}
                    </Link>
                  ),
                  by: `${SEVERITY_LABELS[row.severity]} · ${INCIDENT_STATUS_LABELS[row.status]}`,
                  at: row.occurredAt,
                }))}
              />
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
