/** The export Route Handler, with the real database and file renderers. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { GET } from "@/app/api/reports/[key]/export/route";
import { dataRows, readSheet } from "../helpers/export-files";
import { seedIdentityData } from "../helpers/seed";
import {
  createPhase7World,
  resetDatabaseRows,
  seedTask,
  type Phase7World,
} from "../helpers/phase7";

const session = vi.hoisted(() => ({
  current: null as null | { user: { id: string; sessionVersion: number } },
}));

vi.mock("@/lib/auth/auth", () => ({ auth: async () => session.current }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

let world: Phase7World;

const signIn = (userId: string) => {
  session.current = { user: { id: userId, sessionVersion: 0 } };
};

const request = (key: string, query: Record<string, string>) =>
  GET(new Request(`http://internal/api/reports/${key}/export?${new URLSearchParams(query)}`), {
    params: Promise.resolve({ key }),
  });

const excel = (over: Record<string, string> = {}) => ({
  format: "xlsx",
  fiscalYearId: world.fiscalYear,
  ...over,
});

const codeOf = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

beforeAll(seedIdentityData);
beforeEach(async () => {
  session.current = null;
  world = await createPhase7World();
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

describe("GET /api/reports/{key}/export", () => {
  it("rejects an anonymous caller", async () => {
    const response = await request("tasks", excel());

    expect(response.status).toBe(401);
  });

  it("enforces a pending password change", async () => {
    await prisma.user.update({ where: { id: world.admin }, data: { mustChangePassword: true } });
    signIn(world.admin);

    const response = await request("tasks", excel());

    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe("PASSWORD_CHANGE_REQUIRED");
  });

  it("rejects people without the export permission", async () => {
    signIn(world.staff.userId);

    const response = await request("tasks", excel());

    expect(response.status).toBe(403);
    await expect(prisma.auditLog.count({ where: { action: "report.exported" } })).resolves.toBe(0);
  });

  it.each([
    ["secrets", {}, 404, "REPORT_NOT_FOUND"],
    ["tasks", { format: "csv" }, 400, "INVALID_FORMAT"],
    ["tasks", { format: "__proto__" }, 400, "INVALID_FORMAT"],
    ["tasks", { fiscalYearId: "" }, 400, "VALIDATION_ERROR"],
    ["tasks", { departmentId: "1 OR 1=1" }, 400, "VALIDATION_ERROR"],
    ["tasks", { status: "EVERYTHING" }, 400, "INVALID_FILTER"],
  ])("answers %s %o with %i", async (key, over, status, code) => {
    signIn(world.admin);

    const response = await request(key, excel(over));

    expect(response.status).toBe(status);
    expect(await codeOf(response)).toBe(code);
  });

  it("refuses a query that repeats a filter", async () => {
    signIn(world.admin);

    const response = await GET(
      new Request(
        `http://internal/api/reports/tasks/export?format=xlsx&fiscalYearId=${world.fiscalYear}&departmentId=${world.departmentA}&departmentId=${world.departmentB}`,
      ),
      { params: Promise.resolve({ key: "tasks" }) },
    );

    expect(response.status).toBe(400);
  });

  it("downloads a private file holding only the filtered rows", async () => {
    const kept = await seedTask(world, { due: "2026-02-01" });
    await seedTask(world, { due: "2026-02-01", departmentId: world.departmentB });
    signIn(world.admin);

    const response = await request("tasks", excel({ departmentId: world.departmentA }));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(response.headers.get("content-disposition")).toContain("sru-ccms-tasks-2569.xlsx");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    const rows = dataRows(await readSheet(Buffer.from(await response.arrayBuffer())), "เลขที่งาน");
    expect(rows.map((row) => row[0])).toEqual([kept.taskNo]);
  });

  it("serves PDF", async () => {
    signIn(world.auditor.userId);

    const response = await request("executive", excel({ format: "pdf" }));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(
      Buffer.from(await response.arrayBuffer())
        .subarray(0, 5)
        .toString(),
    ).toBe("%PDF-");
  });
});
