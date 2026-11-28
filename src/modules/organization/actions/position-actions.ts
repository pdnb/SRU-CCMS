"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/modules/identity/action-state";
import {
  actorForPermission,
  formBoolean,
  formOptionalString,
  formString,
  toActionError,
} from "@/modules/identity/actions/action-helpers";
import {
  createPosition,
  deletePosition,
  updatePosition,
} from "@/modules/organization/position-service";
import { positionCreateSchema } from "@/modules/organization/schemas";

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
}

function parsePosition(formData: FormData) {
  return positionCreateSchema.safeParse({
    code: formString(formData, "code"),
    name: formString(formData, "name"),
    level: formString(formData, "level") || 0,
    description: formOptionalString(formData, "description"),
    isActive: formBoolean(formData, "isActive"),
  });
}

export async function createPositionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let positionId: string;

  try {
    const actor = await actorForPermission("organization.positions.create");
    const parsed = parsePosition(formData);

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    positionId = await createPosition(parsed.data, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างตำแหน่งได้");
  }

  revalidatePath("/organization/positions");
  redirect(`/organization/positions/${positionId}?created=1`);
}

export async function updatePositionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const positionId = formString(formData, "positionId");

  try {
    const actor = await actorForPermission("organization.positions.update");
    const parsed = parsePosition(formData);

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await updatePosition(positionId, parsed.data, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถแก้ไขตำแหน่งได้");
  }

  revalidatePath("/organization/positions");
  revalidatePath(`/organization/positions/${positionId}`);
  return { status: "success", message: "บันทึกข้อมูลตำแหน่งเรียบร้อยแล้ว" };
}

const deleteSchema = z.object({ positionId: z.uuid() });

export async function deletePositionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("organization.positions.delete");
    const parsed = deleteSchema.safeParse({ positionId: formString(formData, "positionId") });

    if (!parsed.success) {
      return { status: "error", message: "รหัสตำแหน่งไม่ถูกต้อง" };
    }

    await deletePosition(parsed.data.positionId, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถลบตำแหน่งได้");
  }

  revalidatePath("/organization/positions");
  redirect("/organization/positions?deleted=1");
}
