/**
 * Pure organizational-hierarchy helpers.
 * Kept dependency-free so tree building, cycle detection and path labels can be
 * unit-tested without a database.
 */

export interface DepartmentRow {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface DepartmentTreeNode extends DepartmentRow {
  depth: number;
  children: DepartmentTreeNode[];
}

/** Builds a forest from flat rows. Orphans (missing parent) become roots. */
export function buildDepartmentTree(rows: readonly DepartmentRow[]): DepartmentTreeNode[] {
  const nodes = new Map<string, DepartmentTreeNode>();
  const roots: DepartmentTreeNode[] = [];

  for (const row of rows) {
    nodes.set(row.id, { ...row, depth: 0, children: [] });
  }

  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortRecursive = (list: DepartmentTreeNode[], depth: number): void => {
    list.sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        a.name.localeCompare(b.name, "th") ||
        a.code.localeCompare(b.code),
    );
    for (const item of list) {
      item.depth = depth;
      sortRecursive(item.children, depth + 1);
    }
  };

  sortRecursive(roots, 0);
  return roots;
}

/** Flattens a tree to pre-order rows with an explicit depth for table rendering. */
export function flattenDepartmentTree(nodes: readonly DepartmentTreeNode[]): DepartmentTreeNode[] {
  const flat: DepartmentTreeNode[] = [];
  const walk = (list: readonly DepartmentTreeNode[]): void => {
    for (const node of list) {
      flat.push(node);
      walk(node.children);
    }
  };
  walk(nodes);
  return flat;
}

export function collectDescendantIds(
  rootId: string,
  rows: readonly Pick<DepartmentRow, "id" | "parentId">[],
): Set<string> {
  const childrenByParent = new Map<string, string[]>();

  for (const row of rows) {
    if (!row.parentId) continue;
    const list = childrenByParent.get(row.parentId) ?? [];
    list.push(row.id);
    childrenByParent.set(row.parentId, list);
  }

  const result = new Set<string>();
  const queue = [...(childrenByParent.get(rootId) ?? [])];

  while (queue.length > 0) {
    const current = queue.shift() as string;
    if (result.has(current)) continue;
    result.add(current);
    queue.push(...(childrenByParent.get(current) ?? []));
  }

  return result;
}

/**
 * Returns true when assigning `parentId` to `departmentId` would create a cycle
 * (self-parent or a descendant as parent).
 */
export function wouldCreateCycle(
  departmentId: string,
  parentId: string | null,
  rows: readonly Pick<DepartmentRow, "id" | "parentId">[],
): boolean {
  if (!parentId) return false;
  if (parentId === departmentId) return true;

  const parentById = new Map(rows.map((row) => [row.id, row.parentId]));
  let current: string | null | undefined = parentId;
  const visited = new Set<string>();
  let guard = 0;

  while (current) {
    if (current === departmentId) return true;
    if (visited.has(current) || guard > rows.length + 1) break;
    visited.add(current);
    current = parentById.get(current) ?? null;
    guard += 1;
  }

  return false;
}

/** Human-readable path such as "ศูนย์คอมพิวเตอร์ / ฝ่ายบริการ / งานเครือข่าย". */
export function departmentPathLabel(
  departmentId: string,
  rows: readonly Pick<DepartmentRow, "id" | "name" | "parentId">[],
): string {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const names: string[] = [];
  let current = byId.get(departmentId);
  const seen = new Set<string>();
  let guard = 0;

  while (current && !seen.has(current.id) && guard <= rows.length) {
    names.unshift(current.name);
    seen.add(current.id);
    current = current.parentId ? byId.get(current.parentId) : undefined;
    guard += 1;
  }

  return names.join(" / ");
}

/** Returns the numeric level (0 = root) for a department. */
export function departmentDepth(
  departmentId: string,
  rows: readonly Pick<DepartmentRow, "id" | "parentId">[],
): number {
  const parentById = new Map(rows.map((row) => [row.id, row.parentId]));
  let depth = 0;
  let current = parentById.get(departmentId) ?? null;
  const seen = new Set<string>([departmentId]);
  let guard = 0;

  while (current && !seen.has(current) && guard <= rows.length) {
    depth += 1;
    seen.add(current);
    current = parentById.get(current) ?? null;
    guard += 1;
  }

  return depth;
}
