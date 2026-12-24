import { ActionForm } from "@/components/common/ActionForm";
import type { Option } from "@/components/common/field-utils";
import { CheckField, SelectField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";
import { saveSubnetAction } from "@/modules/infrastructure/actions/infra-actions";

export function SubnetForm({
  subnet,
  departments,
}: {
  subnet?: {
    id: string;
    code: string;
    name: string;
    cidr: string;
    gateway: string | null;
    vlanId: number | null;
    departmentId: string;
    description: string | null;
    isActive: boolean;
  };
  departments: Option[];
}) {
  return (
    <ActionForm
      action={saveSubnetAction}
      fields={subnet ? { subnetId: subnet.id } : {}}
      submitLabel={subnet ? "บันทึกเครือข่าย" : "สร้างเครือข่าย"}
      className={styles.form}
    >
      <div className={styles.grid}>
        <TextField id="subnet-code" name="code" label="รหัส" required defaultValue={subnet?.code} />
        <TextField id="subnet-name" name="name" label="ชื่อ" required defaultValue={subnet?.name} />
        <TextField
          id="subnet-cidr"
          name="cidr"
          label="เลขเครือข่าย (CIDR)"
          required
          placeholder="192.168.10.0/24"
          defaultValue={subnet?.cidr}
        />
        <TextField
          id="subnet-gateway"
          name="gateway"
          label="Gateway"
          defaultValue={subnet?.gateway ?? ""}
        />
        <TextField
          id="subnet-vlan"
          name="vlanId"
          label="VLAN ID"
          type="number"
          min={1}
          max={4094}
          defaultValue={subnet?.vlanId ?? ""}
        />
        <SelectField
          id="subnet-department"
          name="departmentId"
          label="หน่วยงานรับผิดชอบ"
          required
          options={departments}
          emptyLabel="เลือกหน่วยงาน"
          defaultValue={subnet?.departmentId ?? ""}
        />
        <TextField
          id="subnet-description"
          name="description"
          label="คำอธิบาย"
          defaultValue={subnet?.description ?? ""}
        />
      </div>
      <CheckField name="isActive" label="เปิดให้จ่าย IP" defaultChecked={subnet?.isActive ?? true} />
    </ActionForm>
  );
}
