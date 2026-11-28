/** True for a Prisma unique-constraint violation (P2002). */
export function isUniqueError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

/** True when a PostgreSQL exclusion constraint (SQLSTATE 23P01) rejected a write. */
export function isExclusionError(error: unknown): boolean {
  return error instanceof Error && /23P01|exclusion constraint/i.test(error.message);
}
