import { activeCell } from "@/components/common/field-utils";
import { DataTable } from "@/components/common/DataTable";
import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import { ActionForm } from "@/components/common/ActionForm";
import { CheckField, TextField } from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import {
  saveAssetCategoryAction,
  saveAssetLocationAction,
} from "@/modules/asset-management/actions/asset-actions";
import {
  listAssetCategories,
  listAssetLocations,
} from "@/modules/asset-management/reference-service";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "หมวดและสถานที่ทรัพย์สิน" };

type Category = Awaited<ReturnType<typeof listAssetCategories>>[number];
type Location = Awaited<ReturnType<typeof listAssetLocations>>[number];

function CategoryForm({ row }: { row?: Category }) {
  const id = row?.id ?? "new-category";

  return (
    <ActionForm
      action={saveAssetCategoryAction}
      fields={row ? { id: row.id } : {}}
      submitLabel={row ? "บันทึก" : "เพิ่มหมวดหมู่"}
      className={styles.form}
      resetOnSuccess={!row}
    >
      <div className={styles.grid}>
        <TextField id={`${id}-code`} name="code" label="รหัส" required defaultValue={row?.code} />
        <TextField id={`${id}-name`} name="name" label="ชื่อ" required defaultValue={row?.name} />
        <TextField
          id={`${id}-description`}
          name="description"
          label="คำอธิบาย"
          defaultValue={row?.description ?? ""}
        />
      </div>
      <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked={row?.isActive ?? true} />
    </ActionForm>
  );
}

function LocationForm({ row }: { row?: Location }) {
  const id = row?.id ?? "new-location";

  return (
    <ActionForm
      action={saveAssetLocationAction}
      fields={row ? { id: row.id } : {}}
      submitLabel={row ? "บันทึก" : "เพิ่มสถานที่"}
      className={styles.form}
      resetOnSuccess={!row}
    >
      <div className={styles.grid}>
        <TextField id={`${id}-code`} name="code" label="รหัส" required defaultValue={row?.code} />
        <TextField id={`${id}-name`} name="name" label="ชื่อ" required defaultValue={row?.name} />
        <TextField
          id={`${id}-building`}
          name="building"
          label="อาคาร"
          defaultValue={row?.building ?? ""}
        />
        <TextField id={`${id}-floor`} name="floor" label="ชั้น" defaultValue={row?.floor ?? ""} />
        <TextField id={`${id}-room`} name="room" label="ห้อง" defaultValue={row?.room ?? ""} />
      </div>
      <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked={row?.isActive ?? true} />
    </ActionForm>
  );
}

export default async function AssetSettingsPage() {
  await requireWorkPage("assets.reference.manage", "/assets/settings");
  const [categories, locations] = await Promise.all([listAssetCategories(), listAssetLocations()]);

  return (
    <>
      <PageHeader title="หมวดและสถานที่ทรัพย์สิน" />
      <div className={styles.stack}>
        <SectionCard
          title={`หมวดหมู่ทรัพย์สิน (${categories.length})`}
          extra={
            <ActionPanel label="เพิ่มหมวดหมู่" type="primary">
              <CategoryForm />
            </ActionPanel>
          }
        >
          <DataTable
            columns={[
              { key: "name", title: "หมวดหมู่" },
              { key: "status", title: "สถานะ", width: 130 },
              { key: "edit", title: "จัดการ", width: 110 },
            ]}
            rows={categories.map((row) => ({
              key: row.id,
              cells: {
                name: { text: row.name, sub: row.code },
                status: activeCell(row.isActive),
                edit: {
                  node: (
                    <ActionPanel label="แก้ไข" title={`แก้ไข ${row.name}`} size="small">
                      <CategoryForm row={row} />
                    </ActionPanel>
                  ),
                },
              },
            }))}
          />
        </SectionCard>
        <SectionCard
          title={`สถานที่ (${locations.length})`}
          extra={
            <ActionPanel label="เพิ่มสถานที่" type="primary">
              <LocationForm />
            </ActionPanel>
          }
        >
          <DataTable
            columns={[
              { key: "name", title: "สถานที่" },
              { key: "status", title: "สถานะ", width: 130 },
              { key: "edit", title: "จัดการ", width: 110 },
            ]}
            rows={locations.map((row) => ({
              key: row.id,
              cells: {
                name: {
                  text: row.name,
                  sub: [row.code, row.building, row.floor, row.room].filter(Boolean).join(" · "),
                },
                status: activeCell(row.isActive),
                edit: {
                  node: (
                    <ActionPanel label="แก้ไข" title={`แก้ไข ${row.name}`} size="small">
                      <LocationForm row={row} />
                    </ActionPanel>
                  ),
                },
              },
            }))}
          />
        </SectionCard>
      </div>
    </>
  );
}
