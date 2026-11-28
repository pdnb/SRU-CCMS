import { describe, expect, it } from "vitest";
import {
  buildDepartmentTree,
  collectDescendantIds,
  departmentDepth,
  departmentPathLabel,
  flattenDepartmentTree,
  wouldCreateCycle,
  type DepartmentRow,
} from "@/modules/organization/hierarchy";

const rows: DepartmentRow[] = [
  { id: "a", code: "A", name: "ศูนย์คอมพิวเตอร์", parentId: null, sortOrder: 0, isActive: true },
  { id: "b", code: "B", name: "ฝ่ายบริการ", parentId: "a", sortOrder: 1, isActive: true },
  { id: "c", code: "C", name: "ฝ่ายโครงสร้าง", parentId: "a", sortOrder: 2, isActive: true },
  { id: "d", code: "D", name: "งานเครือข่าย", parentId: "c", sortOrder: 0, isActive: true },
];

describe("buildDepartmentTree", () => {
  it("builds a sorted hierarchy with depth", () => {
    const tree = buildDepartmentTree(rows);

    expect(tree).toHaveLength(1);
    expect(tree[0]!.id).toBe("a");
    expect(tree[0]!.children.map((child) => child.id)).toEqual(["b", "c"]);
    expect(tree[0]!.children[1]!.children[0]!.id).toBe("d");
    expect(tree[0]!.children[1]!.children[0]!.depth).toBe(2);
  });

  it("treats orphans as roots", () => {
    const tree = buildDepartmentTree([
      ...rows,
      { id: "x", code: "X", name: "ไม่มีแม่", parentId: "missing", sortOrder: 0, isActive: true },
    ]);
    expect(tree.map((node) => node.id)).toContain("x");
  });

  it("flattens depth-first", () => {
    const flat = flattenDepartmentTree(buildDepartmentTree(rows));
    expect(flat.map((node) => node.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("collectDescendantIds", () => {
  it("collects all descendants of a department", () => {
    const descendants = collectDescendantIds("a", rows);
    expect([...descendants].sort()).toEqual(["b", "c", "d"]);
  });

  it("returns an empty set for a leaf", () => {
    expect(collectDescendantIds("b", rows).size).toBe(0);
  });
});

describe("wouldCreateCycle", () => {
  it("rejects self-parenting", () => {
    expect(wouldCreateCycle("a", "a", rows)).toBe(true);
  });

  it("rejects moving a department under its descendant", () => {
    expect(wouldCreateCycle("a", "d", rows)).toBe(true);
    expect(wouldCreateCycle("c", "d", rows)).toBe(true);
  });

  it("allows an unrelated parent and null", () => {
    expect(wouldCreateCycle("b", "c", rows)).toBe(false);
    expect(wouldCreateCycle("a", null, rows)).toBe(false);
  });
});

describe("departmentPathLabel / departmentDepth", () => {
  it("builds a readable path", () => {
    expect(departmentPathLabel("d", rows)).toBe("ศูนย์คอมพิวเตอร์ / ฝ่ายโครงสร้าง / งานเครือข่าย");
  });

  it("computes depth", () => {
    expect(departmentDepth("a", rows)).toBe(0);
    expect(departmentDepth("d", rows)).toBe(2);
  });
});
