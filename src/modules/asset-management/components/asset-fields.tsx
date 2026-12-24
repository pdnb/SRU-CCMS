import { toDateInput, type Option } from "@/components/common/field-utils";
import { SelectField, TextAreaField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";
import type { AssetDetail } from "@/modules/asset-management/asset-query-service";

export function AssetDetailFields({
  categories,
  asset,
}: {
  categories: Option[];
  asset?: AssetDetail["asset"];
}) {
  return (
    <>
      <div className={styles.grid}>
        <TextField id="name" name="name" label="ชื่อทรัพย์สิน" required defaultValue={asset?.name} />
        <SelectField
          id="categoryId"
          name="categoryId"
          label="หมวดหมู่"
          required
          options={categories}
          emptyLabel="เลือกหมวดหมู่"
          defaultValue={asset?.categoryId ?? ""}
        />
        <TextField
          id="propertyNumber"
          name="propertyNumber"
          label="หมายเลขครุภัณฑ์"
          defaultValue={asset?.propertyNumber ?? ""}
        />
        <TextField
          id="serialNumber"
          name="serialNumber"
          label="Serial number"
          defaultValue={asset?.serialNumber ?? ""}
        />
        <TextField
          id="manufacturer"
          name="manufacturer"
          label="ผู้ผลิต"
          defaultValue={asset?.manufacturer ?? ""}
        />
        <TextField id="model" name="model" label="รุ่น" defaultValue={asset?.model ?? ""} />
        <TextField
          id="purchaseDate"
          name="purchaseDate"
          label="วันที่จัดซื้อ"
          type="date"
          defaultValue={toDateInput(asset?.purchaseDate)}
        />
        <TextField
          id="purchasePrice"
          name="purchasePrice"
          label="ราคา (บาท)"
          inputMode="decimal"
          defaultValue={asset?.purchasePrice?.toFixed(2) ?? ""}
        />
        <TextField
          id="warrantyEndDate"
          name="warrantyEndDate"
          label="สิ้นสุดการรับประกัน"
          type="date"
          defaultValue={toDateInput(asset?.warrantyEndDate)}
        />
      </div>
      <TextAreaField
        id="specification"
        name="specification"
        label="คุณลักษณะ (CPU, RAM, ระบบปฏิบัติการ ฯลฯ)"
        maxLength={1000}
        defaultValue={asset?.specification ?? ""}
      />
      <TextAreaField id="note" name="note" label="หมายเหตุ" defaultValue={asset?.note ?? ""} />
    </>
  );
}

export function CustodyFields({
  idPrefix = "",
  departments,
  locations,
  personnel,
  values,
}: {
  idPrefix?: string;
  departments: Option[];
  locations: Option[];
  personnel: Option[];
  values?: { departmentId: string; locationId: string; holderPersonnelId: string };
}) {
  return (
    <div className={styles.grid}>
      <SelectField
        id={`${idPrefix}departmentId`}
        name="departmentId"
        label="หน่วยงานเจ้าของ"
        required
        options={departments}
        emptyLabel="เลือกหน่วยงาน"
        defaultValue={values?.departmentId ?? ""}
      />
      <SelectField
        id={`${idPrefix}locationId`}
        name="locationId"
        label="สถานที่ตั้ง"
        options={locations}
        emptyLabel="ไม่ระบุ"
        defaultValue={values?.locationId ?? ""}
      />
      <SelectField
        id={`${idPrefix}holderPersonnelId`}
        name="holderPersonnelId"
        label="ผู้ถือครอง"
        options={personnel}
        emptyLabel="ไม่มีผู้ถือครอง"
        defaultValue={values?.holderPersonnelId ?? ""}
      />
    </div>
  );
}
