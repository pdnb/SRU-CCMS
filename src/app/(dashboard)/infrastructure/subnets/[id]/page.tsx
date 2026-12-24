import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import Link from "next/link";
import { Space, Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { toOptions, withCurrent } from "@/components/common/field-utils";
import { SelectField, TextField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { RecordList } from "@/components/common/RecordList";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { allocateIpAction, releaseIpAction } from "@/modules/infrastructure/actions/infra-actions";
import { SubnetForm } from "@/modules/infrastructure/components/SubnetForm";
import { listSystemOptions } from "@/modules/infrastructure/form-options-service";
import { getSubnetDetail } from "@/modules/infrastructure/infra-query-service";
import { IP_STATUS_LABELS } from "@/modules/infrastructure/labels";
import { departmentOptions } from "@/modules/service-shared/form-options";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "รายละเอียดเครือข่าย" };

export default async function SubnetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { context } = await requireWorkPage(
    "infrastructure.systems.read",
    "/infrastructure/subnets",
  );
  const { id } = await params;
  const { subnet, addresses, can } = await loadOrNotFound(id, () => getSubnetDetail(id, context));
  const [systems, departments] = await Promise.all([
    can.manage ? listSystemOptions(context) : [],
    can.manage ? departmentOptions(context, "infrastructure.systems.manage") : [],
  ]);
  const inUse = addresses.filter((row) => !row.releasedAt);
  const released = addresses.filter((row) => row.releasedAt);

  return (
    <>
      <PageHeader
        title={subnet.name}
        description={[
          subnet.code,
          subnet.cidr,
          subnet.gateway ? `gateway ${subnet.gateway}` : null,
          subnet.vlanId ? `VLAN ${subnet.vlanId}` : null,
          subnet.department.name,
        ]
          .filter(Boolean)
          .join(" · ")}
        status={subnet.isActive ? null : <Tag>ปิดใช้งาน</Tag>}
        back={{ href: "/infrastructure/subnets", label: "กลับรายการเครือข่าย" }}
        extra={
          can.manage ? (
            <ActionPanel label="แก้ไขข้อมูลเครือข่าย">
              <SubnetForm
                subnet={subnet}
                departments={withCurrent(departments, {
                  value: subnet.departmentId,
                  label: subnet.department.name,
                })}
              />
            </ActionPanel>
          ) : null
        }
      />

      <div className={styles.stack}>
        <SectionCard
          title={`หมายเลข IP ที่ใช้อยู่ (${inUse.length})`}
          extra={
            can.manage && subnet.isActive ? (
              <ActionPanel label="บันทึกการใช้ IP" type="primary">
                <ActionForm
                  action={allocateIpAction}
                  fields={{ subnetId: subnet.id }}
                  submitLabel="บันทึก"
                  className={styles.form}
                  resetOnSuccess
                >
                  <div className={styles.grid}>
                    <TextField id="ip-address" name="address" label="หมายเลข IP" required />
                    <SelectField
                      id="ip-status"
                      name="status"
                      label="ประเภท"
                      options={toOptions(IP_STATUS_LABELS)}
                      defaultValue="ASSIGNED"
                    />
                    <SelectField
                      id="ip-system"
                      name="systemId"
                      label="ใช้กับระบบ"
                      emptyLabel="ไม่ระบุ"
                      options={systems.map((row) => ({ value: row.id, label: row.label }))}
                    />
                    <TextField id="ip-hostname" name="hostname" label="Hostname" />
                    <TextField id="ip-description" name="description" label="คำอธิบาย" />
                  </div>
                </ActionForm>
              </ActionPanel>
            ) : null
          }
        >
          <div className={styles.stack}>
            <RecordList
              emptyText="ยังไม่มีหมายเลขที่ใช้อยู่"
              entries={inUse.map((row) => ({
                id: row.id,
                title: (
                  <Space wrap size={4}>
                    <strong>{row.address}</strong>
                    <Tag>{IP_STATUS_LABELS[row.status]}</Tag>
                    {row.system ? (
                      <Link href={`/infrastructure/systems/${row.system.id}`}>
                        {row.system.code}
                      </Link>
                    ) : null}
                  </Space>
                ),
                by: row.allocatedByName,
                at: row.allocatedAt,
                body: [row.hostname, row.description].filter(Boolean).join(" · "),
                extra: can.manage ? (
                  <ActionForm
                    action={releaseIpAction}
                    fields={{ subnetId: subnet.id, ipId: row.id }}
                    submitLabel="คืนหมายเลข"
                    confirmText={`ยืนยันการคืน ${row.address} ใช่หรือไม่`}
                    size="small"
                    primary={false}
                  />
                ) : null,
              }))}
            />
          </div>
        </SectionCard>

        <SectionCard title={`ประวัติการคืนหมายเลข (${released.length})`}>
          <RecordList
            variant="timeline"
            entries={released.map((row) => ({
              id: row.id,
              title: `${row.address}${row.system ? ` · ${row.system.code}` : ""}`,
              by: `ใช้โดยบันทึกของ ${row.allocatedByName} ตั้งแต่ ${formatThaiDateTime(row.allocatedAt)} · คืนโดย ${row.releasedByName}`,
              at: row.releasedAt!,
              body: [row.hostname, row.description].filter(Boolean).join(" · "),
            }))}
          />
        </SectionCard>
      </div>
    </>
  );
}
