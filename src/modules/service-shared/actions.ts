/** Server Action plumbing shared by the Phase 5 modules. */
import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/modules/identity/action-state";
import { formString, toActionError } from "@/modules/identity/actions/action-helpers";

export function formFields<K extends string>(
  formData: FormData,
  keys: readonly K[],
): Record<K, string> {
  return Object.fromEntries(keys.map((key) => [key, formString(formData, key)])) as Record<
    K,
    string
  >;
}

/** Creates a record and opens it. `redirect` must stay outside the try block. */
export async function createAndOpen(
  failure: string,
  paths: { list: string; detail: (id: string) => string },
  run: () => Promise<string>,
): Promise<ActionState> {
  let id: string;

  try {
    id = await run();
  } catch (error) {
    return toActionError(error, failure);
  }

  revalidatePath(paths.list);
  redirect(paths.detail(id));
}
