import "server-only";
import { prisma } from "@/lib/db/prisma";
import { logger } from "@/lib/logger";

export type PublicSettings = Record<string, unknown>;

/**
 * Public settings are safe for rendering in the application shell.
 * A database outage must not take down the shell, so failures return an empty
 * record and callers fall back to static defaults.
 */
export async function getPublicSettings(): Promise<PublicSettings> {
  try {
    const rows = await prisma.systemSetting.findMany({
      where: { isPublic: true },
      select: { key: true, value: true },
    });

    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  } catch (error) {
    logger.warn({ err: error }, "Unable to load public system settings; using defaults");
    return {};
  }
}

export function getStringSetting(settings: PublicSettings, key: string, fallback: string): string {
  const value = settings[key];
  return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}
