"use client";

import { ActionForm } from "@/components/common/ActionForm";
import { SelectField, TextField } from "@/components/common/fields";
import type { ActionState } from "@/modules/identity/action-state";
import { createPersonnelAction } from "@/modules/organization/actions/personnel-actions";
import {
  addTeamMemberAction,
  endTeamMemberAction,
} from "@/modules/organization/actions/team-actions";
import styles from "@/components/common/records.module.css";

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

export interface SelectOption {
  id: string;
  label: string;
}

export interface PersonnelFormData {
  id?: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  displayName: string;
  email: string;
  phone: string;
  hiredAt: string;
  status: "ACTIVE" | "INACTIVE" | "RETIRED";
  departmentId: string;
  positionId: string;
  userId: string;
}

const toFieldOptions = (rows: SelectOption[]) =>
  rows.map((row) => ({ value: row.id, label: row.label }));

export function PersonnelCreateForm({
  departments,
  positions,
  users,
}: {
  departments: SelectOption[];
  positions: SelectOption[];
  users: SelectOption[];
}) {
  return (
    <ActionForm action={createPersonnelAction} submitLabel="สร้างข้อมูลบุคลากร" className={styles.form}>
      <div className={styles.grid}>
        <TextField
          id="p-code"
          name="employeeCode"
          label="รหัสบุคลากร"
          placeholder="เช่น SRU-CC-001"
          required
        />
        <TextField id="p-email" name="email" label="อีเมล" type="email" />
        <TextField id="p-first" name="firstName" label="ชื่อ" required />
        <TextField id="p-last" name="lastName" label="นามสกุล" required />
        <TextField id="p-display" name="displayName" label="ชื่อที่แสดง (ไม่บังคับ)" />
        <TextField id="p-phone" name="phone" label="เบอร์โทร" />
        <SelectField
          id="p-dept"
          name="departmentId"
          label="หน่วยงาน"
          emptyLabel="— เลือกหน่วยงาน —"
          options={toFieldOptions(departments)}
          required
        />
        <SelectField
          id="p-pos"
          name="positionId"
          label="ตำแหน่ง"
          emptyLabel="— ไม่ระบุ —"
          options={toFieldOptions(positions)}
        />
        <TextField id="p-hiredAt" name="hiredAt" label="วันที่เริ่มงาน" type="date" />
        <TextField id="p-startDate" name="startDate" label="วันที่เริ่มดำรงตำแหน่ง" type="date" />
        <SelectField
          id="p-user"
          name="userId"
          label="เชื่อมบัญชีผู้ใช้"
          emptyLabel="— ไม่เชื่อม —"
          options={toFieldOptions(users)}
        />
      </div>
    </ActionForm>
  );
}

export function PersonnelEditForm({ data, action }: { data: PersonnelFormData; action: Action }) {
  return (
    <ActionForm
      action={action}
      fields={data.id ? { personnelId: data.id } : undefined}
      submitLabel="บันทึกข้อมูล"
      className={styles.form}
    >
      <div className={styles.grid}>
        <TextField
          id="pe-first"
          name="firstName"
          label="ชื่อ"
          defaultValue={data.firstName}
          required
        />
        <TextField
          id="pe-last"
          name="lastName"
          label="นามสกุล"
          defaultValue={data.lastName}
          required
        />
        <TextField
          id="pe-display"
          name="displayName"
          label="ชื่อที่แสดง"
          defaultValue={data.displayName}
        />
        <TextField id="pe-email" name="email" label="อีเมล" type="email" defaultValue={data.email} />
        <TextField id="pe-phone" name="phone" label="เบอร์โทร" defaultValue={data.phone} />
        <TextField
          id="pe-hiredAt"
          name="hiredAt"
          label="วันที่เริ่มงาน"
          type="date"
          defaultValue={data.hiredAt}
        />
      </div>
    </ActionForm>
  );
}

export function PersonnelAssignForm({
  personnelId,
  departments,
  positions,
  action,
}: {
  personnelId: string;
  departments: SelectOption[];
  positions: SelectOption[];
  action: Action;
}) {
  return (
    <ActionForm
      action={action}
      fields={{ personnelId }}
      submitLabel="บันทึกการมอบหมาย"
      className={styles.form}
      resetOnSuccess
    >
      <div className={styles.grid}>
        <SelectField
          id="pa-dept"
          name="departmentId"
          label="หน่วยงานใหม่"
          emptyLabel="— เลือกหน่วยงาน —"
          options={toFieldOptions(departments)}
          required
        />
        <SelectField
          id="pa-pos"
          name="positionId"
          label="ตำแหน่ง"
          emptyLabel="— ไม่ระบุ —"
          options={toFieldOptions(positions)}
        />
        <TextField id="pa-start" name="startDate" label="วันที่เริ่ม" type="date" />
        <TextField id="pa-note" name="note" label="หมายเหตุ" />
      </div>
    </ActionForm>
  );
}

export function PersonnelStatusForm({
  personnelId,
  currentStatus,
  action,
}: {
  personnelId: string;
  currentStatus: "ACTIVE" | "INACTIVE" | "RETIRED";
  action: Action;
}) {
  return (
    <ActionForm
      action={action}
      fields={{ personnelId }}
      submitLabel="เปลี่ยนสถานะ"
      className={styles.form}
    >
      <div className={styles.grid}>
        <SelectField
          id="ps-status"
          name="status"
          label="สถานะ"
          defaultValue={currentStatus}
          options={[
            { value: "ACTIVE", label: "ปฏิบัติงาน" },
            { value: "INACTIVE", label: "ระงับ/ไม่ปฏิบัติงาน" },
            { value: "RETIRED", label: "พ้นสภาพ" },
          ]}
        />
        <TextField id="ps-ended" name="endedAt" label="วันที่สิ้นสุด (ถ้าไม่ปฏิบัติงาน/พ้นสภาพ)" type="date" />
      </div>
    </ActionForm>
  );
}

export function LinkUserForm({
  personnelId,
  currentUserId,
  users,
  action,
}: {
  personnelId: string;
  currentUserId: string;
  users: SelectOption[];
  action: Action;
}) {
  return (
    <ActionForm
      action={action}
      fields={{ personnelId }}
      submitLabel="บันทึกการเชื่อมบัญชี"
      className={styles.form}
    >
      <SelectField
        id="lu-user"
        name="userId"
        label="บัญชีผู้ใช้ที่เชื่อม"
        hint="ใช้สำหรับให้บุคลากรเห็นข้อมูลของตนเองและกำหนด data scope (SELF/TEAM/DEPARTMENT)"
        emptyLabel="— ไม่เชื่อม —"
        options={toFieldOptions(users)}
        defaultValue={currentUserId}
      />
    </ActionForm>
  );
}

export function TeamMemberForm({
  teamId,
  personnel,
}: {
  teamId: string;
  personnel: SelectOption[];
}) {
  return (
    <ActionForm
      action={addTeamMemberAction}
      fields={{ teamId }}
      submitLabel="เพิ่มสมาชิก"
      className={styles.form}
      resetOnSuccess
    >
      <div className={styles.gridThree}>
        <SelectField
          id="tm-personnel"
          name="personnelId"
          label="บุคลากร"
          emptyLabel="— เลือกบุคลากร —"
          options={toFieldOptions(personnel)}
          required
        />
        <SelectField
          id="tm-role"
          name="role"
          label="บทบาทในทีม"
          defaultValue="MEMBER"
          options={[
            { value: "MEMBER", label: "สมาชิก" },
            { value: "LEADER", label: "หัวหน้าทีม" },
          ]}
        />
        <TextField id="tm-start" name="startDate" label="วันที่เริ่ม" type="date" />
      </div>
    </ActionForm>
  );
}

export function EndTeamMemberForm({
  memberId,
  memberName,
  teamId,
}: {
  memberId: string;
  memberName: string;
  teamId: string;
}) {
  return (
    <ActionForm
      action={endTeamMemberAction}
      fields={{ memberId, teamId }}
      submitLabel="ถอดออก"
      className={styles.inlineForm}
      primary={false}
      danger
    >
      <input
        name="endDate"
        type="date"
        className={styles.control}
        aria-label={`วันที่สิ้นสุดของ ${memberName}`}
      />
    </ActionForm>
  );
}
