import { ActionForm } from "@/components/common/ActionForm";
import { toOptions, type Option } from "@/components/common/field-utils";
import { SelectField, TextAreaField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";
import { saveSystemAction } from "@/modules/infrastructure/actions/infra-actions";
import type { SystemDetail } from "@/modules/infrastructure/infra-query-service";
import {
  SEVERITY_LABELS,
  SYSTEM_STATUS_LABELS,
  SYSTEM_TYPE_LABELS,
} from "@/modules/infrastructure/labels";

export interface SystemFormOptions {
  departments: Option[];
  locations: Option[];
  personnel: Option[];
  assets: Option[];
  hosts: Option[];
}

export function SystemForm({
  system,
  options,
}: {
  system?: SystemDetail["system"];
  options: SystemFormOptions;
}) {
  const optional = (
    name: "locationId" | "assetId" | "ownerPersonnelId" | "hostSystemId",
    label: string,
    choices: Option[],
    hint?: string,
  ) => (
    <SelectField
      id={`system-${name}`}
      name={name}
      label={label}
      options={choices}
      emptyLabel="ไม่ระบุ"
      defaultValue={system?.[name] ?? ""}
      hint={hint}
    />
  );
  const text = (
    name: "hostname" | "operatingSystem" | "manufacturer" | "model" | "serviceUrl" | "ssid",
    label: string,
  ) => (
    <TextField
      id={`system-${name}`}
      name={name}
      label={label}
      defaultValue={system?.[name] ?? ""}
    />
  );

  return (
    <ActionForm
      action={saveSystemAction}
      fields={system ? { systemId: system.id } : {}}
      submitLabel={system ? "บันทึกข้อมูลระบบ" : "ขึ้นทะเบียนระบบ"}
      className={styles.form}
    >
      <div className={styles.grid}>
        <TextField id="system-code" name="code" label="รหัส" required defaultValue={system?.code} />
        <TextField id="system-name" name="name" label="ชื่อ" required defaultValue={system?.name} />
        <SelectField
          id="system-type"
          name="type"
          label="ประเภท"
          options={toOptions(SYSTEM_TYPE_LABELS)}
          defaultValue={system?.type ?? "SERVER"}
        />
        <SelectField
          id="system-status"
          name="status"
          label="สถานะ"
          options={toOptions(SYSTEM_STATUS_LABELS)}
          defaultValue={system?.status ?? "OPERATIONAL"}
        />
        <SelectField
          id="system-criticality"
          name="criticality"
          label="ระดับความสำคัญ"
          options={toOptions(SEVERITY_LABELS)}
          defaultValue={system?.criticality ?? "MEDIUM"}
        />
        <SelectField
          id="system-department"
          name="departmentId"
          label="หน่วยงานรับผิดชอบ"
          required
          options={options.departments}
          emptyLabel="เลือกหน่วยงาน"
          defaultValue={system?.departmentId ?? ""}
        />
        {optional("ownerPersonnelId", "ผู้รับผิดชอบ", options.personnel)}
        {optional("locationId", "สถานที่ตั้ง", options.locations)}
        {optional("assetId", "ครุภัณฑ์ในทะเบียน", options.assets)}
        {optional("hostSystemId", "ทำงานบนเครื่อง", options.hosts, "ใช้กับประเภทบริการ")}
        {text("hostname", "Hostname")}
        {text("operatingSystem", "ระบบปฏิบัติการ / เฟิร์มแวร์")}
        {text("manufacturer", "ผู้ผลิต")}
        {text("model", "รุ่น")}
        {text("serviceUrl", "URL ของบริการ")}
        {text("ssid", "SSID (Wi-Fi)")}
      </div>
      <TextAreaField
        id="system-description"
        name="description"
        label="รายละเอียด"
        defaultValue={system?.description ?? ""}
      />
    </ActionForm>
  );
}
