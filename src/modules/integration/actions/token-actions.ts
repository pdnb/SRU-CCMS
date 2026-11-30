"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/modules/identity/action-state";
import { formString, toActionError } from "@/modules/identity/actions/action-helpers";
import { createApiToken, revokeApiToken } from "@/modules/integration/token-service";
import { performAction, requireId, workRequest } from "@/modules/work-management/actions/helpers";

const MANAGE = "system.api_tokens.manage";
const PAGE = "/system/api-tokens";

export async function createApiTokenAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const { actor, context } = await workRequest(MANAGE);
    const { token } = await createApiToken(
      {
        name: formString(formData, "name"),
        userId: formString(formData, "userId"),
        scopes: formData.getAll("scopes").filter((value) => typeof value === "string"),
        expiresInDays: Number(formString(formData, "expiresInDays")),
      },
      actor,
      context,
    );
    revalidatePath(PAGE);
    // Shown once to the person who created it; it is not stored anywhere.
    return { status: "success", message: "ออกโทเค็นแล้ว", secret: token };
  } catch (error) {
    return toActionError(error, "ไม่สามารถออกโทเค็นได้");
  }
}

export async function revokeApiTokenAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  return performAction(
    { success: "เพิกถอนโทเค็นแล้ว", failure: "ไม่สามารถเพิกถอนโทเค็นได้", paths: () => [PAGE] },
    async () => {
      const { actor, context } = await workRequest(MANAGE);
      await revokeApiToken(requireId(formData, "tokenId"), actor, context);
    },
  );
}
