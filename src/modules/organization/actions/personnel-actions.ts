"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/modules/identity/action-state";
import {
  formOptionalString,
  formString,
  toActionError,
} from "@/modules/identity/actions/action-helpers";
import { actorAndScopeForPermission } from "@/modules/organization/actions/helpers";
import {
  assignPersonnel,
  createPersonnel,
  linkPersonnelUser,
  setPersonnelStatus,
  updatePersonnel,
} from "@/modules/organization/personnel-service";
import {
  personnelAssignSchema,
  personnelCreateSchema,
  personnelLinkUserSchema,
  personnelStatusUpdateSchema,
  personnelUpdateSchema,
} from "@/modules/organization/schemas";

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
}

export async function createPersonnelAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let personnelId: string;

  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.personnel.create");

    const parsed = personnelCreateSchema.safeParse({
      employeeCode: formString(formData, "employeeCode"),
      firstName: formString(formData, "firstName"),
      lastName: formString(formData, "lastName"),
      displayName: formOptionalString(formData, "displayName"),
      email: formString(formData, "email"),
      phone: formOptionalString(formData, "phone"),
      hiredAt: formOptionalString(formData, "hiredAt"),
      userId: formString(formData, "userId"),
      departmentId: formString(formData, "departmentId"),
      positionId: formString(formData, "positionId"),
      startDate: formOptionalString(formData, "startDate"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    personnelId = await createPersonnel(parsed.data, actor, scope);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างข้อมูลบุคลากรได้");
  }

  revalidatePath("/organization/personnel");
  redirect(`/organization/personnel/${personnelId}?created=1`);
}

export async function updatePersonnelAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const personnelId = formString(formData, "personnelId");

  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.personnel.update");

    const parsed = personnelUpdateSchema.safeParse({
      personnelId,
      firstName: formString(formData, "firstName"),
      lastName: formString(formData, "lastName"),
      displayName: formOptionalString(formData, "displayName"),
      email: formString(formData, "email"),
      phone: formOptionalString(formData, "phone"),
      hiredAt: formOptionalString(formData, "hiredAt"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await updatePersonnel(parsed.data, actor, scope);
  } catch (error) {
    return toActionError(error, "ไม่สามารถแก้ไขข้อมูลบุคลากรได้");
  }

  revalidatePath(`/organization/personnel/${personnelId}`);
  revalidatePath("/organization/personnel");
  return { status: "success", message: "บันทึกข้อมูลบุคลากรเรียบร้อยแล้ว" };
}

export async function setPersonnelStatusAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const personnelId = formString(formData, "personnelId");

  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.personnel.deactivate");

    const parsed = personnelStatusUpdateSchema.safeParse({
      personnelId,
      status: formString(formData, "status"),
      endedAt: formOptionalString(formData, "endedAt"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await setPersonnelStatus(
      parsed.data.personnelId,
      parsed.data.status,
      parsed.data.endedAt,
      actor,
      scope,
    );
  } catch (error) {
    return toActionError(error, "ไม่สามารถเปลี่ยนสถานะบุคลากรได้");
  }

  revalidatePath(`/organization/personnel/${personnelId}`);
  revalidatePath("/organization/personnel");
  return { status: "success", message: "เปลี่ยนสถานะบุคลากรเรียบร้อยแล้ว" };
}

export async function assignPersonnelAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const personnelId = formString(formData, "personnelId");

  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.personnel.assign");

    const parsed = personnelAssignSchema.safeParse({
      personnelId,
      departmentId: formString(formData, "departmentId"),
      positionId: formString(formData, "positionId"),
      startDate: formOptionalString(formData, "startDate"),
      note: formOptionalString(formData, "note"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await assignPersonnel(parsed.data, actor, scope);
  } catch (error) {
    return toActionError(error, "ไม่สามารถมอบหมายหน่วยงาน/ตำแหน่งได้");
  }

  revalidatePath(`/organization/personnel/${personnelId}`);
  return { status: "success", message: "บันทึกการมอบหมายและประวัติเรียบร้อยแล้ว" };
}

export async function linkPersonnelUserAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const personnelId = formString(formData, "personnelId");

  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.personnel.update");

    const parsed = personnelLinkUserSchema.safeParse({
      personnelId,
      userId: formString(formData, "userId"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await linkPersonnelUser(parsed.data.personnelId, parsed.data.userId, actor, scope);
  } catch (error) {
    return toActionError(error, "ไม่สามารถเชื่อมบัญชีผู้ใช้ได้");
  }

  revalidatePath(`/organization/personnel/${personnelId}`);
  return { status: "success", message: "เชื่อมบัญชีผู้ใช้เรียบร้อยแล้ว" };
}
