/** Department trees as id lists, for filters that include sub-units. */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { collectDescendantIds } from "@/modules/organization/hierarchy";

const links = () => prisma.department.findMany({ select: { id: true, parentId: true } });

/** The department and everything under it. */
export async function departmentSubtree(departmentId: string): Promise<string[]> {
  return [departmentId, ...collectDescendantIds(departmentId, await links())];
}

/** The department and its parents, nearest first. */
export async function departmentAncestors(departmentId: string): Promise<string[]> {
  const parents = new Map((await links()).map((row) => [row.id, row.parentId]));
  const chain: string[] = [];
  for (
    let id: string | null = departmentId;
    id && !chain.includes(id);
    id = parents.get(id) ?? null
  ) {
    chain.push(id);
  }
  return chain;
}
