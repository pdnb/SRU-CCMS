/**
 * Server Actions are public HTTP endpoints, so each must authorize on its own.
 * Only the Next.js request context and the Auth.js cookie lookup are replaced;
 * roles, permissions and session version are read from PostgreSQL for real.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { ActionState } from "@/modules/identity/action-state";
import {
  createDepartmentAction,
  deleteDepartmentAction,
  updateDepartmentAction,
} from "@/modules/organization/actions/department-actions";
import {
  assignPersonnelAction,
  createPersonnelAction,
  linkPersonnelUserAction,
  setPersonnelStatusAction,
  updatePersonnelAction,
} from "@/modules/organization/actions/personnel-actions";
import {
  createPositionAction,
  deletePositionAction,
  updatePositionAction,
} from "@/modules/organization/actions/position-actions";
import {
  addTeamMemberAction,
  createTeamAction,
  deleteTeamAction,
  endTeamMemberAction,
  updateTeamAction,
} from "@/modules/organization/actions/team-actions";
import {
  createFiscalYearAction,
  setCurrentFiscalYearAction,
  setFiscalYearClosedAction,
} from "@/modules/system/actions/fiscal-year-actions";
import {
  createCategoryAction,
  createItemAction,
  deleteCategoryAction,
  deleteItemAction,
  updateCategoryAction,
  updateItemAction,
} from "@/modules/system/actions/master-data-actions";
import { clearUsers, seedIdentityData } from "../helpers/seed";
import { clearOrganization } from "../helpers/organization";

const session = vi.hoisted(() => ({
  current: null as null | { user: { id: string; sessionVersion: number } },
}));

vi.mock("@/lib/auth/auth", () => ({ auth: async () => session.current }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

type Action = (previous: ActionState, formData: FormData) => Promise<ActionState>;

const mutations: Array<[string, Action]> = Object.entries({
  createDepartmentAction,
  updateDepartmentAction,
  deleteDepartmentAction,
  createPositionAction,
  updatePositionAction,
  deletePositionAction,
  createTeamAction,
  updateTeamAction,
  deleteTeamAction,
  addTeamMemberAction,
  endTeamMemberAction,
  createPersonnelAction,
  updatePersonnelAction,
  setPersonnelStatusAction,
  assignPersonnelAction,
  linkPersonnelUserAction,
  createFiscalYearAction,
  setCurrentFiscalYearAction,
  setFiscalYearClosedAction,
  createCategoryAction,
  updateCategoryAction,
  deleteCategoryAction,
  createItemAction,
  updateItemAction,
  deleteItemAction,
});

const run = (action: Action, fields: Record<string, string> = {}) => {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  return action({ status: "idle" }, formData);
};

describe("organization Server Action authorization (PostgreSQL)", () => {
  const signInAs = async (roleCode: string) => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const user = await prisma.user.create({
      data: {
        username: `action-${roleCode.toLowerCase()}`,
        roles: { create: { roleId: role.id, scope: "ALL" } },
      },
    });
    session.current = { user: { id: user.id, sessionVersion: user.sessionVersion } };
    return user.id;
  };

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    session.current = null;
    await clearOrganization();
    await clearUsers();
  });

  afterAll(async () => {
    await clearOrganization();
    await clearUsers();
    await prisma.$disconnect();
  });

  it.each(mutations)("%s rejects an anonymous caller", async (_name, action) => {
    await expect(run(action)).resolves.toEqual({ status: "error", message: "กรุณาเข้าสู่ระบบ" });
  });

  it.each(mutations)("%s rejects a role without the permission", async (_name, action) => {
    await signInAs("STAFF");

    await expect(run(action)).resolves.toEqual({
      status: "error",
      message: "คุณไม่มีสิทธิ์ดำเนินการนี้",
    });
  });

  it("rejects a revoked session even for a super administrator", async () => {
    const userId = await signInAs("SUPER_ADMIN");
    await prisma.user.update({ where: { id: userId }, data: { sessionVersion: 1 } });

    await expect(
      run(createPositionAction, { code: "REVOKED", name: "ไม่ควรสร้าง" }),
    ).resolves.toMatchObject({ status: "error", message: "กรุณาเข้าสู่ระบบ" });
    expect(await prisma.position.count()).toBe(0);
  });

  it("lets an authorized administrator create and records the actor", async () => {
    const userId = await signInAs("SUPER_ADMIN");

    await expect(
      run(createPositionAction, { code: "pos_ok", name: "ตำแหน่งทดสอบ", isActive: "on" }),
    ).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });

    const position = await prisma.position.findUniqueOrThrow({ where: { code: "POS_OK" } });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: position.id } });
    expect(audit.actorUserId).toBe(userId);
  });
});
