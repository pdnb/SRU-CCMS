import { ActionForm } from "@/components/common/ActionForm";
import { toOptions, type Option } from "@/components/common/field-utils";
import { SelectField, TextAreaField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";
import { saveLaboratoryAction } from "@/modules/laboratory/actions/lab-actions";
import { LAB_STATUS_LABELS } from "@/modules/laboratory/labels";
import type { LaboratoryDetail } from "@/modules/laboratory/lab-query-service";

export function LaboratoryForm({
  lab,
  departments,
  locations,
  personnel,
}: {
  lab?: LaboratoryDetail["lab"];
  departments: Option[];
  locations: Option[];
  personnel: Option[];
}) {
  return (
    <ActionForm
      action={saveLaboratoryAction}
      fields={lab ? { labId: lab.id } : {}}
      submitLabel={lab ? "บันทึกข้อมูลห้อง" : "สร้างห้องปฏิบัติการ"}
      className={styles.form}
    >
      <div className={styles.grid}>
        <TextField id="lab-code" name="code" label="รหัสห้อง" required defaultValue={lab?.code} />
        <TextField id="lab-name" name="name" label="ชื่อห้อง" required defaultValue={lab?.name} />
        <SelectField
          id="lab-department"
          name="departmentId"
          label="หน่วยงานรับผิดชอบ"
          required
          options={departments}
          emptyLabel="เลือกหน่วยงาน"
          defaultValue={lab?.departmentId ?? ""}
        />
        <SelectField
          id="lab-location"
          name="locationId"
          label="สถานที่ (อาคาร/ชั้น/ห้อง)"
          required
          options={locations}
          emptyLabel="เลือกสถานที่"
          defaultValue={lab?.locationId ?? ""}
          hint="กำหนดรายการสถานที่ที่เมนูหมวดและสถานที่ทรัพย์สิน"
        />
        <SelectField
          id="lab-caretaker"
          name="caretakerPersonnelId"
          label="ผู้ดูแลห้อง"
          options={personnel}
          emptyLabel="ไม่ระบุ"
          defaultValue={lab?.caretakerPersonnelId ?? ""}
        />
        <TextField
          id="lab-capacity"
          name="capacity"
          label="จำนวนที่นั่ง"
          type="number"
          min={0}
          required
          defaultValue={lab?.capacity}
        />
        <SelectField
          id="lab-status"
          name="status"
          label="สถานะ"
          options={toOptions(LAB_STATUS_LABELS)}
          defaultValue={lab?.status ?? "ACTIVE"}
        />
      </div>
      <TextAreaField
        id="lab-description"
        name="description"
        label="รายละเอียดห้อง"
        defaultValue={lab?.description ?? ""}
      />
    </ActionForm>
  );
}
