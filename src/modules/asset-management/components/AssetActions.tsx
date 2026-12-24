import { RecordActions } from "@/components/common/RecordActions";
import { ActionForm } from "@/components/common/ActionForm";
import { toOptions, withCurrent, type Option } from "@/components/common/field-utils";
import { CheckField, SelectField, TextAreaField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";
import {
  openAssetMaintenanceAction,
  setAssetStatusAction,
  transferAssetAction,
  updateAssetAction,
} from "@/modules/asset-management/actions/asset-actions";
import type { AssetDetail } from "@/modules/asset-management/asset-query-service";
import {
  AssetDetailFields,
  CustodyFields,
} from "@/modules/asset-management/components/asset-fields";
import { ASSET_STATUS_LABELS, MAINTENANCE_TYPE_LABELS } from "@/modules/asset-management/labels";
import { canSetAssetStatus } from "@/modules/asset-management/rules";

export interface AssetFormOptions {
  categories: Option[];
  departments: Option[];
  locations: Option[];
  personnel: Option[];
}

export function AssetActions({
  detail,
  options,
}: {
  detail: AssetDetail;
  options: AssetFormOptions;
}) {
  const { asset, can, tickets } = detail;
  const form = { fields: { assetId: asset.id }, className: styles.form };

  return (
    <RecordActions
      actions={[
        {
          key: "transfer",
          label: "โอนหรือคืนทรัพย์สิน",
          offered: can.transfer,
          step: true,
          content: (
            <ActionForm
              {...form}
              action={transferAssetAction}
              submitLabel="บันทึกการโอน"
              confirmText="ยืนยันการโอนทรัพย์สินนี้ใช่หรือไม่"
            >
              <CustodyFields
                idPrefix="transfer-"
                departments={withCurrent(options.departments, {
                  value: asset.departmentId,
                  label: asset.department.name,
                })}
                locations={withCurrent(
                  options.locations,
                  asset.locationId
                    ? { value: asset.locationId, label: asset.location!.name }
                    : null,
                )}
                personnel={withCurrent(
                  options.personnel,
                  asset.holderPersonnelId
                    ? { value: asset.holderPersonnelId, label: asset.holder!.displayName }
                    : null,
                )}
                values={{
                  departmentId: asset.departmentId,
                  locationId: asset.locationId ?? "",
                  holderPersonnelId: asset.holderPersonnelId ?? "",
                }}
              />
              <TextField id="transfer-reason" name="reason" label="เหตุผลการโอน" required />
            </ActionForm>
          ),
        },
        {
          key: "maintenance",
          label: "เปิดรายการซ่อมบำรุง",
          offered: can.openMaintenance,
          content: (
            <ActionForm
              {...form}
              action={openAssetMaintenanceAction}
              submitLabel="เปิดรายการ"
              resetOnSuccess
            >
              <div className={styles.grid}>
                <SelectField
                  id="maintenance-type"
                  name="type"
                  label="ประเภท"
                  options={toOptions(MAINTENANCE_TYPE_LABELS)}
                  defaultValue="CORRECTIVE"
                />
                <TextField
                  id="maintenance-start"
                  name="startedOn"
                  label="วันที่เริ่ม"
                  type="date"
                  required
                />
                <TextField id="maintenance-title" name="title" label="หัวข้องาน" required />
                <TextField id="maintenance-vendor" name="vendor" label="ผู้ให้บริการภายนอก" />
                <SelectField
                  id="maintenance-ticket"
                  name="ticketId"
                  label="เรื่องแจ้งที่เกี่ยวข้อง"
                  emptyLabel="ไม่ระบุ"
                  options={tickets.map((row) => ({
                    value: row.id,
                    label: `${row.ticketNo} ${row.title}`,
                  }))}
                />
              </div>
              <TextAreaField id="maintenance-description" name="description" label="รายละเอียด" />
              <CheckField name="outOfService" label="นำออกจากการใช้งานระหว่างซ่อม" />
            </ActionForm>
          ),
        },
        {
          key: "status",
          label: "เปลี่ยนสถานะ",
          offered: can.changeStatus,
          kind: "dialog",
          content: (
            <ActionForm
              {...form}
              action={setAssetStatusAction}
              submitLabel="บันทึกสถานะ"
              confirmText="ยืนยันการเปลี่ยนสถานะใช่หรือไม่ (การจำหน่ายย้อนกลับไม่ได้)"
            >
              <SelectField
                id="status-value"
                name="status"
                label="สถานะใหม่"
                emptyLabel="เลือกสถานะ"
                required
                options={toOptions(ASSET_STATUS_LABELS).filter((option) =>
                  canSetAssetStatus(asset.status, option.value as typeof asset.status),
                )}
              />
              <TextField id="status-reason" name="reason" label="เหตุผล" required />
            </ActionForm>
          ),
        },
        {
          key: "edit",
          label: "แก้ไขข้อมูลทรัพย์สิน",
          offered: can.edit,
          content: (
            <ActionForm {...form} action={updateAssetAction} submitLabel="บันทึกข้อมูล">
              <AssetDetailFields
                asset={asset}
                categories={withCurrent(options.categories, {
                  value: asset.categoryId,
                  label: asset.category.name,
                })}
              />
            </ActionForm>
          ),
        },
      ]}
    />
  );
}
