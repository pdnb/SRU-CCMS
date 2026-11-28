"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/modules/identity/action-state";
import {
  formBoolean,
  formOptionalString,
  formString,
  toActionError,
} from "@/modules/identity/actions/action-helpers";
import { actorAndScopeForPermission } from "@/modules/organization/actions/helpers";
import {
  addTeamMember,
  createTeam,
  deleteTeam,
  endTeamMember,
  updateTeam,
} from "@/modules/organization/team-service";
import {
  addTeamMemberSchema,
  endTeamMemberSchema,
  teamCreateSchema,
} from "@/modules/organization/schemas";

function firstIssue(error: { issues: Array<{ message: string }> }): string {
  return error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
}

function parseTeam(formData: FormData) {
  return teamCreateSchema.safeParse({
    departmentId: formString(formData, "departmentId"),
    code: formString(formData, "code"),
    name: formString(formData, "name"),
    description: formOptionalString(formData, "description"),
    isActive: formBoolean(formData, "isActive"),
  });
}

export async function createTeamAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let teamId: string;

  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.teams.create");
    const parsed = parseTeam(formData);

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    teamId = await createTeam(parsed.data, actor, scope);
  } catch (error) {
    return toActionError(error, "ไม่สามารถสร้างทีมงานได้");
  }

  revalidatePath("/organization/teams");
  redirect(`/organization/teams/${teamId}?created=1`);
}

export async function updateTeamAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const teamId = formString(formData, "teamId");

  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.teams.update");
    const parsed = parseTeam(formData);

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await updateTeam(teamId, parsed.data, actor, scope);
  } catch (error) {
    return toActionError(error, "ไม่สามารถแก้ไขทีมงานได้");
  }

  revalidatePath("/organization/teams");
  revalidatePath(`/organization/teams/${teamId}`);
  return { status: "success", message: "บันทึกข้อมูลทีมงานเรียบร้อยแล้ว" };
}

const teamIdSchema = z.object({ teamId: z.uuid() });

export async function deleteTeamAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.teams.delete");
    const parsed = teamIdSchema.safeParse({ teamId: formString(formData, "teamId") });

    if (!parsed.success) {
      return { status: "error", message: "รหัสทีมงานไม่ถูกต้อง" };
    }

    await deleteTeam(parsed.data.teamId, actor, scope);
  } catch (error) {
    return toActionError(error, "ไม่สามารถลบทีมงานได้");
  }

  revalidatePath("/organization/teams");
  redirect("/organization/teams?deleted=1");
}

export async function addTeamMemberAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const teamId = formString(formData, "teamId");

  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.teams.manage_members");

    const parsed = addTeamMemberSchema.safeParse({
      teamId,
      personnelId: formString(formData, "personnelId"),
      role: formString(formData, "role") || "MEMBER",
      startDate: formOptionalString(formData, "startDate"),
      note: formOptionalString(formData, "note"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await addTeamMember(parsed.data, actor, scope);
  } catch (error) {
    return toActionError(error, "ไม่สามารถเพิ่มสมาชิกทีมได้");
  }

  revalidatePath(`/organization/teams/${teamId}`);
  revalidatePath("/organization/teams");
  return { status: "success", message: "เพิ่มสมาชิกทีมเรียบร้อยแล้ว" };
}

export async function endTeamMemberAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const teamId = formString(formData, "teamId");

  try {
    const { actor, scope } = await actorAndScopeForPermission("organization.teams.manage_members");

    const parsed = endTeamMemberSchema.safeParse({
      memberId: formString(formData, "memberId"),
      endDate: formOptionalString(formData, "endDate"),
    });

    if (!parsed.success) {
      return { status: "error", message: firstIssue(parsed.error) };
    }

    await endTeamMember(parsed.data.memberId, parsed.data.endDate, actor, scope);
  } catch (error) {
    return toActionError(error, "ไม่สามารถถอดสมาชิกออกจากทีมได้");
  }

  revalidatePath(`/organization/teams/${teamId}`);
  revalidatePath("/organization/teams");
  return { status: "success", message: "ถอดสมาชิกออกจากทีมเรียบร้อยแล้ว" };
}
