/**
 * Server Actions are public HTTP endpoints. Only the Next.js request context
 * and the Auth.js cookie lookup are replaced; everything else is real.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { ActionState } from "@/modules/identity/action-state";
import * as tokenActions from "@/modules/integration/actions/token-actions";
import * as notificationActions from "@/modules/notification/actions/notification-actions";
import { seedIdentityData } from "../helpers/seed";
import { createWorkWorld, resetDatabaseRows, type WorkWorld } from "../helpers/work";

const session = vi.hoisted(() => ({
  current: null as null | { user: { id: string; sessionVersion: number } },
}));
const navigation = vi.hoisted(() => ({ redirected: "" }));

vi.mock("@/lib/auth/auth", () => ({ auth: async () => session.current }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    navigation.redirected = url;
    throw new Error("NEXT_REDIRECT");
  },
}));

let world: WorkWorld;

beforeAll(seedIdentityData);
beforeEach(async () => {
  world = await createWorkWorld();
  session.current = null;
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

const signIn = (userId: string) => {
  session.current = { user: { id: userId, sessionVersion: 0 } };
};

const form = (fields: Record<string, string | string[]> = {}) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const item of [value].flat()) data.append(key, item);
  }
  return data;
};

const idle: ActionState = { status: "idle" };

const note = (userId: string) =>
  prisma.notification.create({
    data: {
      userId,
      type: "TASK_ASSIGNED",
      category: "TASK",
      title: "ก",
      body: "ข",
      linkPath: "/work/tasks",
      entityType: "task",
      entityId: crypto.randomUUID(),
    },
  });

/** `redirect` throws, so the target is read from the mock. */
async function redirectOf(run: () => Promise<unknown>): Promise<string> {
  navigation.redirected = "";
  await run().catch((error: Error) => {
    if (error.message !== "NEXT_REDIRECT") throw error;
  });
  return navigation.redirected;
}

describe("administration actions", () => {
  const settings = { emailEnabled: "on", TASK: "on", dueSoonDays: "5" };
  const tokenForm = () => ({
    name: "ระบบภายนอก",
    userId: world.admin,
    scopes: ["profile:read"],
    expiresInDays: "30",
  });

  it.each([null, "staff"] as const)("refuses %s", async (who) => {
    if (who) signIn(world.staff.userId);

    for (const run of [
      () => notificationActions.saveNotificationSettingsAction(idle, form(settings)),
      () =>
        notificationActions.retryDeliveryAction(idle, form({ deliveryId: crypto.randomUUID() })),
      () => tokenActions.createApiTokenAction(idle, form(tokenForm())),
      () => tokenActions.revokeApiTokenAction(idle, form({ tokenId: crypto.randomUUID() })),
    ]) {
      await expect(run()).resolves.toMatchObject({ status: "error" });
    }
    await expect(prisma.systemSetting.count()).resolves.toBe(0);
    await expect(prisma.apiToken.count()).resolves.toBe(0);
  });

  it("lets the administrator save settings and issue then revoke a token", async () => {
    signIn(world.admin);

    await expect(
      notificationActions.saveNotificationSettingsAction(idle, form(settings)),
    ).resolves.toMatchObject({ status: "success" });
    await expect(prisma.systemSetting.findFirstOrThrow()).resolves.toMatchObject({
      value: {
        emailEnabled: true,
        dueSoonDays: 5,
        categories: { TASK: true, TICKET: false, WORKLOAD: false, MAINTENANCE: false },
      },
    });

    const issued = await tokenActions.createApiTokenAction(idle, form(tokenForm()));
    expect(issued).toMatchObject({ status: "success", secret: expect.stringMatching(/^sruccms_/) });
    const row = await prisma.apiToken.findFirstOrThrow();
    await expect(
      tokenActions.revokeApiTokenAction(idle, form({ tokenId: row.id })),
    ).resolves.toMatchObject({ status: "success" });
  });
});

describe("personal notification actions", () => {
  it("refuses anonymous callers", async () => {
    const row = await note(world.staff.userId);

    await expect(
      notificationActions.saveEmailPreferencesAction(idle, form({ TASK: "on" })),
    ).resolves.toMatchObject({ status: "error" });
    await expect(
      redirectOf(() =>
        notificationActions.openNotificationAction(form({ notificationId: row.id })),
      ),
    ).resolves.toBe("/login");
    await expect(redirectOf(notificationActions.markAllReadAction)).resolves.toBe("/login");
    await expect(prisma.notification.count({ where: { readAt: null } })).resolves.toBe(1);
  });

  it("only ever changes the signed-in user's own rows", async () => {
    const mine = await note(world.staff.userId);
    const theirs = await note(world.colleague.userId);
    signIn(world.staff.userId);

    await expect(
      redirectOf(() =>
        notificationActions.openNotificationAction(form({ notificationId: theirs.id })),
      ),
    ).resolves.toBe("/notifications");
    await expect(
      redirectOf(() =>
        notificationActions.openNotificationAction(form({ notificationId: mine.id })),
      ),
    ).resolves.toBe("/work/tasks");
    await notificationActions.markAllReadAction();
    await expect(
      notificationActions.saveEmailPreferencesAction(
        idle,
        form({ TICKET: "on", userId: world.colleague.userId }),
      ),
    ).resolves.toMatchObject({ status: "success" });

    await expect(
      prisma.notification.findUniqueOrThrow({ where: { id: theirs.id } }),
    ).resolves.toMatchObject({ readAt: null });
    await expect(
      prisma.notificationPreference.count({ where: { userId: world.colleague.userId } }),
    ).resolves.toBe(0);
  });
});
