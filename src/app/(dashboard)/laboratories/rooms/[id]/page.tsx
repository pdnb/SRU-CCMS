import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import Link from "next/link";
import { Collapse, Col, Descriptions, Row, Space, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { toOptions, withCurrent } from "@/components/common/field-utils";
import { SelectField, TextAreaField, TextField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { RecordList } from "@/components/common/RecordList";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { ASSET_STATUS_LABELS, MAINTENANCE_STATUS_LABELS } from "@/modules/asset-management/labels";
import {
  cancelUsageAction,
  installDeviceAction,
  recordInspectionAction,
  recordUsageAction,
  removeDeviceAction,
} from "@/modules/laboratory/actions/lab-actions";
import { LaboratoryForm } from "@/modules/laboratory/components/LaboratoryForm";
import {
  INSPECTION_RESULT_LABELS,
  LAB_STATUS_COLORS,
  LAB_STATUS_LABELS,
} from "@/modules/laboratory/labels";
import { getLaboratoryDetail, listInstallableAssets } from "@/modules/laboratory/lab-query-service";
import {
  departmentOptions,
  locationOptions,
  personnelOptions,
} from "@/modules/service-shared/form-options";
import { dateText } from "@/modules/service-shared/present";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายละเอียดห้องปฏิบัติการ" };

export default async function LaboratoryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { context } = await requireWorkPage("labs.rooms.read", "/laboratories/rooms");
  const { id } = await params;
  const detail = await loadOrNotFound(id, () => getLaboratoryDetail(id, context));
  const { lab, can } = detail;
  const [departments, locations, personnel, installable] = await Promise.all([
    can.manage ? departmentOptions(context, "labs.rooms.manage") : [],
    can.manage ? locationOptions() : [],
    can.manage ? personnelOptions() : [],
    can.manage ? listInstallableAssets(context) : [],
  ]);
  const fields = { labId: lab.id };

  const info = [
    { key: "department", label: "หน่วยงานรับผิดชอบ", children: lab.department.name },
    { key: "location", label: "สถานที่", children: lab.location.name },
    {
      key: "room",
      label: "อาคาร / ชั้น / ห้อง",
      children: [lab.location.building, lab.location.floor, lab.location.room]
        .map((part) => part ?? "—")
        .join(" / "),
    },
    { key: "capacity", label: "จำนวนที่นั่ง", children: lab.capacity },
    { key: "caretaker", label: "ผู้ดูแลห้อง", children: lab.caretaker?.displayName ?? "—" },
  ];

  return (
    <>
      <PageHeader
        title={lab.name}
        description={lab.code}
        status={<Tag color={LAB_STATUS_COLORS[lab.status]}>{LAB_STATUS_LABELS[lab.status]}</Tag>}
        back={{ href: "/laboratories/rooms", label: "กลับรายการห้อง" }}
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <div className={styles.stack}>
            <SectionCard
              title="ข้อมูลห้อง"
              extra={
                can.manage ? (
                  <ActionPanel label="แก้ไขข้อมูลห้อง" size="small">
                    <LaboratoryForm
                      lab={lab}
                      departments={withCurrent(departments, {
                        value: lab.departmentId,
                        label: lab.department.name,
                      })}
                      locations={withCurrent(locations, {
                        value: lab.locationId,
                        label: lab.location.name,
                      })}
                      personnel={withCurrent(
                        personnel,
                        lab.caretakerPersonnelId
                          ? { value: lab.caretakerPersonnelId, label: lab.caretaker!.displayName }
                          : null,
                      )}
                    />
                  </ActionPanel>
                ) : null
              }
            >
              <div className={styles.stack}>
                <Descriptions column={{ xs: 1, md: 2 }} size="small" items={info} />
                {lab.description ? <div className={styles.preWrap}>{lab.description}</div> : null}
              </div>
            </SectionCard>

            <SectionCard
              title={`เครื่องคอมพิวเตอร์และอุปกรณ์ในห้อง (${detail.devices.length})`}
              extra={
                can.manage && lab.status !== "CLOSED" ? (
                  <ActionPanel label="ติดตั้งเครื่อง" title="ติดตั้งเครื่องในห้อง" kind="dialog" size="small">
                    <ActionForm
                      action={installDeviceAction}
                      fields={fields}
                      submitLabel="บันทึกการติดตั้ง"
                      className={styles.form}
                      resetOnSuccess
                    >
                      <div className={styles.grid}>
                        <SelectField
                          id="install-asset"
                          name="assetId"
                          label="ทรัพย์สินจากทะเบียน"
                          required
                          emptyLabel="เลือกทรัพย์สิน"
                          options={installable.map((asset) => ({
                            value: asset.id,
                            label: `${asset.assetCode} ${asset.name}`,
                          }))}
                        />
                        <TextField
                          id="install-position"
                          name="position"
                          label="ตำแหน่ง (เช่น PC-01)"
                          required
                          maxLength={32}
                        />
                      </div>
                    </ActionForm>
                  </ActionPanel>
                ) : null
              }
            >
              <div className={styles.stack}>
                <RecordList
                  emptyText="ยังไม่มีเครื่องในห้อง"
                  entries={detail.devices.map((device) => ({
                    id: device.id,
                    title: (
                      <Space wrap size={4}>
                        <strong>{device.position}</strong>
                        <Link href={`/assets/registry/${device.asset.id}`}>
                          {device.asset.assetCode} {device.asset.name}
                        </Link>
                        <Tag>{ASSET_STATUS_LABELS[device.asset.status]}</Tag>
                      </Space>
                    ),
                    at: `ติดตั้ง ${formatThaiDateTime(device.installedAt)}`,
                    body: device.asset.specification,
                    extra: can.manage ? (
                      <ActionPanel
                        label="ถอดเครื่อง"
                        title={`ถอดเครื่อง ${device.position}`}
                        kind="dialog"
                        size="small"
                      >
                        <ActionForm
                          action={removeDeviceAction}
                          fields={{ ...fields, deviceId: device.id }}
                          submitLabel="ถอดออกจากห้อง"
                          className={styles.form}
                          danger
                        >
                          <TextField
                            id={`remove-${device.id}`}
                            name="reason"
                            label="เหตุผล"
                            required
                          />
                        </ActionForm>
                      </ActionPanel>
                    ) : null,
                  }))}
                />
                {detail.removedDevices.length > 0 ? (
                  <Collapse
                    items={[
                      {
                        key: "removed",
                        label: `ประวัติเครื่องที่ถอดออก (${detail.removedDevices.length})`,
                        children: (
                          <RecordList
                            variant="timeline"
                            entries={detail.removedDevices.map((device) => ({
                              id: device.id,
                              title: `${device.position} · ${device.asset.assetCode} ${device.asset.name}`,
                              by: device.removedByName ?? undefined,
                              at: device.removedAt!,
                              body: device.removeReason,
                            }))}
                          />
                        ),
                      },
                    ]}
                  />
                ) : null}
              </div>
            </SectionCard>

            <SectionCard title="ประวัติซ่อมบำรุงเครื่องขณะอยู่ในห้อง">
              <RecordList
                entries={detail.maintenance.map((record) => ({
                  id: record.id,
                  title: (
                    <Space wrap size={4}>
                      <strong>{record.title}</strong>
                      <Tag>{MAINTENANCE_STATUS_LABELS[record.status]}</Tag>
                      <Link href={`/assets/registry/${record.asset.id}`}>
                        {record.asset.assetCode}
                      </Link>
                    </Space>
                  ),
                  at: `เริ่ม ${dateText(record.startedOn)}`,
                  body: record.result,
                }))}
              />
            </SectionCard>
          </div>
        </Col>

        <Col xs={24} xl={10}>
          <div className={styles.stack}>
            <SectionCard
              title="การตรวจห้อง"
              extra={
                can.inspect ? (
                  <ActionPanel label="บันทึกผลตรวจ" size="small">
                    <ActionForm
                      action={recordInspectionAction}
                      fields={fields}
                      submitLabel="บันทึกผลตรวจ"
                      className={styles.form}
                      resetOnSuccess
                    >
                      <div className={styles.grid}>
                        <TextField
                          id="inspect-date"
                          name="inspectedOn"
                          label="วันที่ตรวจ"
                          type="date"
                          required
                        />
                        <SelectField
                          id="inspect-result"
                          name="result"
                          label="ผลการตรวจ"
                          options={toOptions(INSPECTION_RESULT_LABELS)}
                          defaultValue="PASS"
                        />
                        <TextField
                          id="inspect-total"
                          name="computersTotal"
                          label="เครื่องทั้งหมด"
                          type="number"
                          min={0}
                          required
                          defaultValue={detail.devices.length}
                        />
                        <TextField
                          id="inspect-working"
                          name="computersWorking"
                          label="เครื่องใช้งานได้"
                          type="number"
                          min={0}
                          required
                        />
                      </div>
                      <TextAreaField id="inspect-notes" name="notes" label="ปัญหาที่พบและการติดตาม" />
                    </ActionForm>
                  </ActionPanel>
                ) : null
              }
            >
              <div className={styles.stack}>
                <RecordList
                  entries={detail.inspections.map((row) => ({
                    id: row.id,
                    title: `${INSPECTION_RESULT_LABELS[row.result]} · ใช้งานได้ ${row.computersWorking}/${row.computersTotal} เครื่อง`,
                    by: row.byName,
                    at: `ตรวจ ${dateText(row.inspectedOn)}`,
                    body: row.notes,
                  }))}
                />
              </div>
            </SectionCard>

            <SectionCard
              title="การใช้ห้องปฏิบัติการ"
              extra={
                can.inspect && lab.status === "ACTIVE" ? (
                  <ActionPanel label="บันทึกการใช้ห้อง" size="small">
                    <ActionForm
                      action={recordUsageAction}
                      fields={fields}
                      submitLabel="บันทึกการใช้ห้อง"
                      className={styles.form}
                      resetOnSuccess
                    >
                      <div className={styles.grid}>
                        <TextField
                          id="usage-start"
                          name="startsAt"
                          label="เริ่ม"
                          type="datetime-local"
                          required
                        />
                        <TextField
                          id="usage-end"
                          name="endsAt"
                          label="สิ้นสุด"
                          type="datetime-local"
                          required
                        />
                        <TextField id="usage-purpose" name="purpose" label="วัตถุประสงค์" required />
                        <TextField id="usage-group" name="userGroup" label="รายวิชา / กลุ่มผู้ใช้" />
                        <TextField
                          id="usage-count"
                          name="attendeeCount"
                          label="จำนวนผู้ใช้"
                          type="number"
                          min={0}
                          required
                        />
                      </div>
                    </ActionForm>
                  </ActionPanel>
                ) : null
              }
            >
              <div className={styles.stack}>
                <RecordList
                  entries={detail.usages.map((row) => ({
                    id: row.id,
                    title: (
                      <Space wrap size={4}>
                        <strong>{row.purpose}</strong>
                        {row.cancelledAt ? <Tag>ยกเลิกแล้ว</Tag> : null}
                      </Space>
                    ),
                    by: row.byName,
                    at: `${formatThaiDateTime(row.startsAt)} – ${formatThaiDateTime(row.endsAt)}`,
                    body: [row.userGroup, `ผู้ใช้ ${row.attendeeCount} คน`]
                      .filter(Boolean)
                      .join(" · "),
                    extra: row.cancellable ? (
                      <ActionForm
                        action={cancelUsageAction}
                        fields={{ ...fields, usageId: row.id }}
                        submitLabel="ยกเลิกบันทึก"
                        confirmText="ยืนยันการยกเลิกบันทึกการใช้ห้องนี้ใช่หรือไม่"
                        size="small"
                        primary={false}
                      />
                    ) : null,
                  }))}
                />
              </div>
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
