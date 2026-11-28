"use client";

import { useActionState } from "react";
import { Input } from "antd";
import { FormFeedback } from "@/components/common/FormFeedback";
import { SubmitButton } from "@/components/common/SubmitButton";
import { initialActionState, type ActionState } from "@/modules/identity/action-state";
import { createPersonnelAction } from "@/modules/organization/actions/personnel-actions";
import {
  addTeamMemberAction,
  endTeamMemberAction,
} from "@/modules/organization/actions/team-actions";
import styles from "./forms.module.css";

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

export function PersonnelCreateForm({
  departments,
  positions,
  users,
}: {
  departments: SelectOption[];
  positions: SelectOption[];
  users: SelectOption[];
}) {
  const [state, formAction] = useActionState(createPersonnelAction, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="p-code" className={styles.label}>
              รหัสบุคลากร <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input id="p-code" name="employeeCode" placeholder="เช่น SRU-CC-001" required />
          </div>
          <div className={styles.field}>
            <label htmlFor="p-email" className={styles.label}>
              อีเมล
            </label>
            <Input id="p-email" name="email" type="email" />
          </div>
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="p-first" className={styles.label}>
              ชื่อ <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input id="p-first" name="firstName" required />
          </div>
          <div className={styles.field}>
            <label htmlFor="p-last" className={styles.label}>
              นามสกุล <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <Input id="p-last" name="lastName" required />
          </div>
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="p-display" className={styles.label}>
              ชื่อที่แสดง (ไม่บังคับ)
            </label>
            <Input id="p-display" name="displayName" />
          </div>
          <div className={styles.field}>
            <label htmlFor="p-phone" className={styles.label}>
              เบอร์โทร
            </label>
            <Input id="p-phone" name="phone" />
          </div>
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="p-dept" className={styles.label}>
              หน่วยงาน <span style={{ color: "#ff4d4f" }}>*</span>
            </label>
            <select
              id="p-dept"
              name="departmentId"
              className={styles.select}
              required
              defaultValue=""
            >
              <option value="">— เลือกหน่วยงาน —</option>
              {departments.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor="p-pos" className={styles.label}>
              ตำแหน่ง
            </label>
            <select id="p-pos" name="positionId" className={styles.select} defaultValue="">
              <option value="">— ไม่ระบุ —</option>
              {positions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.gridThree}>
          <div className={styles.field}>
            <label htmlFor="p-hiredAt" className={styles.label}>
              วันที่เริ่มงาน
            </label>
            <Input id="p-hiredAt" name="hiredAt" type="date" />
          </div>
          <div className={styles.field}>
            <label htmlFor="p-startDate" className={styles.label}>
              วันที่เริ่มดำรงตำแหน่ง
            </label>
            <Input id="p-startDate" name="startDate" type="date" />
          </div>
          <div className={styles.field}>
            <label htmlFor="p-user" className={styles.label}>
              เชื่อมบัญชีผู้ใช้
            </label>
            <select id="p-user" name="userId" className={styles.select} defaultValue="">
              <option value="">— ไม่เชื่อม —</option>
              {users.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <SubmitButton block={false}>สร้างข้อมูลบุคลากร</SubmitButton>
      </form>
    </div>
  );
}

export function PersonnelEditForm({
  data,
  action,
}: {
  data: PersonnelFormData;
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState(action, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="personnelId" value={data.id} />

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="pe-first" className={styles.label}>
              ชื่อ
            </label>
            <Input id="pe-first" name="firstName" defaultValue={data.firstName} required />
          </div>
          <div className={styles.field}>
            <label htmlFor="pe-last" className={styles.label}>
              นามสกุล
            </label>
            <Input id="pe-last" name="lastName" defaultValue={data.lastName} required />
          </div>
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="pe-display" className={styles.label}>
              ชื่อที่แสดง
            </label>
            <Input id="pe-display" name="displayName" defaultValue={data.displayName} />
          </div>
          <div className={styles.field}>
            <label htmlFor="pe-email" className={styles.label}>
              อีเมล
            </label>
            <Input id="pe-email" name="email" type="email" defaultValue={data.email} />
          </div>
        </div>

        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="pe-phone" className={styles.label}>
              เบอร์โทร
            </label>
            <Input id="pe-phone" name="phone" defaultValue={data.phone} />
          </div>
          <div className={styles.field}>
            <label htmlFor="pe-hiredAt" className={styles.label}>
              วันที่เริ่มงาน
            </label>
            <Input id="pe-hiredAt" name="hiredAt" type="date" defaultValue={data.hiredAt} />
          </div>
        </div>

        <SubmitButton block={false}>บันทึกข้อมูล</SubmitButton>
      </form>
    </div>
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
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState(action, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="personnelId" value={personnelId} />

        <div className={styles.gridThree}>
          <div className={styles.field}>
            <label htmlFor="pa-dept" className={styles.label}>
              หน่วยงานใหม่
            </label>
            <select
              id="pa-dept"
              name="departmentId"
              className={styles.select}
              required
              defaultValue=""
            >
              <option value="">— เลือกหน่วยงาน —</option>
              {departments.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor="pa-pos" className={styles.label}>
              ตำแหน่ง
            </label>
            <select id="pa-pos" name="positionId" className={styles.select} defaultValue="">
              <option value="">— ไม่ระบุ —</option>
              {positions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor="pa-start" className={styles.label}>
              วันที่เริ่ม
            </label>
            <Input id="pa-start" name="startDate" type="date" />
          </div>
        </div>

        <div className={styles.field}>
          <label htmlFor="pa-note" className={styles.label}>
            หมายเหตุ
          </label>
          <Input id="pa-note" name="note" />
        </div>

        <SubmitButton block={false}>บันทึกการมอบหมาย</SubmitButton>
      </form>
    </div>
  );
}

export function PersonnelStatusForm({
  personnelId,
  currentStatus,
  action,
}: {
  personnelId: string;
  currentStatus: "ACTIVE" | "INACTIVE" | "RETIRED";
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState(action, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="personnelId" value={personnelId} />
        <div className={styles.gridTwo}>
          <div className={styles.field}>
            <label htmlFor="ps-status" className={styles.label}>
              สถานะ
            </label>
            <select
              id="ps-status"
              name="status"
              className={styles.select}
              defaultValue={currentStatus}
            >
              <option value="ACTIVE">ปฏิบัติงาน</option>
              <option value="INACTIVE">ระงับ/ไม่ปฏิบัติงาน</option>
              <option value="RETIRED">พ้นสภาพ</option>
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor="ps-ended" className={styles.label}>
              วันที่สิ้นสุด (ถ้าไม่ปฏิบัติงาน/พ้นสภาพ)
            </label>
            <Input id="ps-ended" name="endedAt" type="date" />
          </div>
        </div>
        <SubmitButton block={false}>เปลี่ยนสถานะ</SubmitButton>
      </form>
    </div>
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
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
}) {
  const [state, formAction] = useActionState(action, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="personnelId" value={personnelId} />
        <div className={styles.field}>
          <label htmlFor="lu-user" className={styles.label}>
            บัญชีผู้ใช้ที่เชื่อม
          </label>
          <select id="lu-user" name="userId" className={styles.select} defaultValue={currentUserId}>
            <option value="">— ไม่เชื่อม —</option>
            {users.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <span className={styles.hint}>
            ใช้สำหรับให้บุคลากรเห็นข้อมูลของตนเองและกำหนด data scope (SELF/TEAM/DEPARTMENT)
          </span>
        </div>
        <SubmitButton block={false}>บันทึกการเชื่อมบัญชี</SubmitButton>
      </form>
    </div>
  );
}

export function TeamMemberForm({
  teamId,
  personnel,
}: {
  teamId: string;
  personnel: SelectOption[];
}) {
  const [state, formAction] = useActionState(addTeamMemberAction, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.form}>
        <input type="hidden" name="teamId" value={teamId} />
        <div className={styles.gridThree}>
          <div className={styles.field}>
            <label htmlFor="tm-personnel" className={styles.label}>
              บุคลากร
            </label>
            <select
              id="tm-personnel"
              name="personnelId"
              className={styles.select}
              required
              defaultValue=""
            >
              <option value="">— เลือกบุคลากร —</option>
              {personnel.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor="tm-role" className={styles.label}>
              บทบาทในทีม
            </label>
            <select id="tm-role" name="role" className={styles.select} defaultValue="MEMBER">
              <option value="MEMBER">สมาชิก</option>
              <option value="LEADER">หัวหน้าทีม</option>
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor="tm-start" className={styles.label}>
              วันที่เริ่ม
            </label>
            <Input id="tm-start" name="startDate" type="date" />
          </div>
        </div>
        <SubmitButton block={false}>เพิ่มสมาชิก</SubmitButton>
      </form>
    </div>
  );
}

export function EndTeamMemberForm({ memberId, teamId }: { memberId: string; teamId: string }) {
  const [state, formAction] = useActionState(endTeamMemberAction, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      <form action={formAction} className={styles.actions}>
        <input type="hidden" name="memberId" value={memberId} />
        <input type="hidden" name="teamId" value={teamId} />
        <Input
          name="endDate"
          type="date"
          size="small"
          style={{ width: 150 }}
          aria-label="วันที่สิ้นสุด"
        />
        <SubmitButton block={false}>ถอดออก</SubmitButton>
      </form>
    </div>
  );
}
