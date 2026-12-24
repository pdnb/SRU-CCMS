import { ActionPanel } from "@/components/common/ActionPanel";
import { ActionForm } from "@/components/common/ActionForm";
import type { Option } from "@/components/common/field-utils";
import { SelectField, TextField } from "@/components/common/fields";
import type { ActionState } from "@/modules/identity/action-state";
import styles from "./records.module.css";

type Action = (previous: ActionState, formData: FormData) => Promise<ActionState>;

/** Complete-or-cancel controls shared by asset and system maintenance records. */
export function MaintenanceClosure({
  recordId,
  fields,
  complete,
  cancel,
  resultingStatuses,
}: {
  recordId: string;
  fields: Record<string, string>;
  complete: Action;
  cancel: Action;
  /** Offered when the work took the item out of service. */
  resultingStatuses?: Option[];
}) {
  const all = { ...fields, maintenanceId: recordId };

  return (
    <ActionPanel label="ปิดรายการนี้" size="small">
      <div className={styles.stack}>
        <ActionForm
          action={complete}
          fields={all}
          submitLabel="บันทึกว่าเสร็จสิ้น"
          className={styles.form}
        >
          <div className={styles.grid}>
            <TextField
              id={`${recordId}-completed`}
              name="completedOn"
              label="วันที่เสร็จ"
              type="date"
              required
            />
            <TextField
              id={`${recordId}-cost`}
              name="cost"
              label="ค่าใช้จ่าย (บาท)"
              inputMode="decimal"
            />
            <TextField id={`${recordId}-result`} name="result" label="ผลการดำเนินการ" required />
            {resultingStatuses ? (
              <SelectField
                id={`${recordId}-status`}
                name="resultingStatus"
                label="สถานะหลังซ่อม"
                options={resultingStatuses}
                emptyLabel="เลือกสถานะ"
                required
              />
            ) : null}
          </div>
        </ActionForm>
        <ActionForm
          action={cancel}
          fields={all}
          submitLabel="ยกเลิกรายการ"
          confirmText="ยืนยันการยกเลิกรายการซ่อมบำรุงนี้ใช่หรือไม่"
          className={styles.form}
          danger
          primary={false}
        >
          <TextField id={`${recordId}-reason`} name="reason" label="เหตุผลที่ยกเลิก" required />
        </ActionForm>
      </div>
    </ActionPanel>
  );
}
