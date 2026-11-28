"use server";

import { revalidatePath } from "next/cache";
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
  createFiscalYear,
  setCurrentFiscalYear,
  setFiscalYearClosed,
} from "@/modules/system/fiscal-year-service";
import { fiscalYearCreateSchema } from "@/modules/system/schemas";

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
}

export async function createFiscalYearAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.fiscal_years.manage");

    const parsed = fiscalYearCreateSchema.safeParse({
      year: formString(formData, "year"),
      isCurrent: formBoolean(formData, "isCurrent"),
      note: formOptionalString(formData, "note"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await createFiscalYear(parsed.data, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างปีงบประมาณได้");
  }

  revalidatePath("/system/fiscal-years");
  revalidatePath("/dashboard");
  return { status: "success", message: "เพิ่มปีงบประมาณเรียบร้อยแล้ว" };
}

const fiscalYearIdSchema = z.object({ fiscalYearId: z.uuid() });

export async function setCurrentFiscalYearAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.fiscal_years.manage");
    const parsed = fiscalYearIdSchema.safeParse({
      fiscalYearId: formString(formData, "fiscalYearId"),
    });

    if (!parsed.success) {
      return { status: "error", message: "รหัสปีงบประมาณไม่ถูกต้อง" };
    }

    await setCurrentFiscalYear(parsed.data.fiscalYearId, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถกำหนดปีงบประมาณปัจจุบันได้");
  }

  revalidatePath("/system/fiscal-years");
  revalidatePath("/dashboard");
  return { status: "success", message: "กำหนดปีงบประมาณปัจจุบันเรียบร้อยแล้ว" };
}

export async function setFiscalYearClosedAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await actorForPermission("system.fiscal_years.manage");
    const parsed = fiscalYearIdSchema.extend({ isClosed: z.boolean() }).safeParse({
      fiscalYearId: formString(formData, "fiscalYearId"),
      isClosed: formBoolean(formData, "isClosed"),
    });

    if (!parsed.success) {
      return { status: "error", message: "ข้อมูลไม่ถูกต้อง" };
    }

    await setFiscalYearClosed(parsed.data.fiscalYearId, parsed.data.isClosed, actor);
  } catch (error) {
    return toActionError(error, "ไม่สามารถเปลี่ยนสถานะปีงบประมาณได้");
  }

  revalidatePath("/system/fiscal-years");
  revalidatePath("/dashboard");
  return { status: "success", message: "เปลี่ยนสถานะปีงบประมาณเรียบร้อยแล้ว" };
}
