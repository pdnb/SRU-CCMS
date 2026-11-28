import { notFound } from "next/navigation";
import { z } from "zod";
import { isAppError } from "@/lib/errors/app-error";

/**
 * Loads a record for a detail page. Missing and out-of-scope records both render
 * 404 (so existence is not disclosed); any other failure reaches the error
 * boundary instead of being disguised as "not found".
 */
export async function loadOrNotFound<T>(id: string, loader: () => Promise<T>): Promise<T> {
  if (!z.uuid().safeParse(id).success) {
    notFound();
  }

  try {
    return await loader();
  } catch (error) {
    if (isAppError(error) && (error.httpStatus === 403 || error.httpStatus === 404)) {
      notFound();
    }
    throw error;
  }
}
