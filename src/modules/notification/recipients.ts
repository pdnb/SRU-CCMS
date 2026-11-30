/**
 * Resolves who should be told, using the same authority rules that decide who
 * may act. Queries run one at a time so they are safe inside a transaction.
 */
import "server-only";
import type { PermissionCode } from "@/modules/identity/permissions";
import type { Tx } from "@/modules/service-shared/records";
import type { WorkContext } from "@/modules/work-management/access";
import { loadWorkContext } from "@/modules/work-management/work-context-service";

export interface Candidate {
  id: string;
  context: WorkContext;
}

/** Candidates already loaded, so a long scan works out each one's authority once. */
export type Directory = Map<PermissionCode, Candidate[]>;

async function candidatesFor(tx: Tx, permission: PermissionCode): Promise<Candidate[]> {
  const users = await tx.user.findMany({
    where: {
      status: "ACTIVE",
      roles: { some: { role: { permissions: { some: { permission: { code: permission } } } } } },
    },
    select: { id: true },
    orderBy: { id: "asc" },
  });

  const candidates: Candidate[] = [];
  for (const user of users) {
    candidates.push({ id: user.id, context: await loadWorkContext(user.id, tx) });
  }
  return candidates;
}

export async function usersWho(
  tx: Tx,
  permission: PermissionCode,
  accepts: (context: WorkContext) => boolean,
  directory?: Directory,
): Promise<string[]> {
  const candidates = directory?.get(permission) ?? (await candidatesFor(tx, permission));
  directory?.set(permission, candidates);

  return candidates.filter((candidate) => accepts(candidate.context)).map(({ id }) => id);
}

export async function usersOfPersonnel(tx: Tx, personnelIds: readonly string[]): Promise<string[]> {
  if (personnelIds.length === 0) return [];
  const rows = await tx.personnel.findMany({
    where: { id: { in: [...personnelIds] }, status: "ACTIVE", userId: { not: null } },
    select: { userId: true },
  });
  return rows.map((row) => row.userId!);
}
