/**
 * The release job runs the seed on every deployment, so it must add what a new
 * version needs without undoing anything an administrator changed.
 */
import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { SYSTEM_ROLES } from "@/modules/identity/roles";
import { clearUsers } from "../helpers/seed";

const ADMIN_PASSWORD = "Kp7!vN2qLx9#Rm4t";

function seed(env: Record<string, string> = {}) {
  const result = spawnSync("pnpm exec tsx prisma/seed.ts", {
    shell: true,
    encoding: "utf8",
    env: {
      ...process.env,
      NODE_ENV: "production",
      SEED_ADMIN_USERNAME: "release-admin",
      SEED_ADMIN_EMAIL: "release-admin@sru.ac.th",
      SEED_ADMIN_PASSWORD: ADMIN_PASSWORD,
      SEED_RESET_ROLE_PERMISSIONS: "",
      ...env,
    },
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function run(env: Record<string, string> = {}) {
  const result = seed(env);
  expect(result.status, result.output).toBe(0);
}

const role = (code: string) => prisma.role.findUniqueOrThrow({ where: { code } });

async function permissionsOf(code: string): Promise<string[]> {
  const rows = await prisma.rolePermission.findMany({
    where: { role: { code } },
    select: { permission: { select: { code: true } } },
  });
  return rows.map((row) => row.permission.code).sort();
}

const staffDefaults = [...SYSTEM_ROLES.find((entry) => entry.code === "STAFF")!.permissions].sort();

async function resetReferenceData(): Promise<void> {
  await clearUsers();
  await prisma.rolePermission.deleteMany();
  await prisma.role.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.systemSetting.deleteMany();
}

describe("seed on repeated releases", () => {
  beforeAll(async () => {
    await resetReferenceData();
    run();
  }, 120_000);

  afterAll(async () => {
    await resetReferenceData();
  });

  it("creates the default role permissions and one administrator on a new database", async () => {
    expect(await permissionsOf("STAFF")).toEqual(staffDefaults);
    expect(await prisma.user.count()).toBe(1);
  });

  it("keeps a permission an administrator removed from a role", async () => {
    const revoked = staffDefaults[0]!;
    await prisma.rolePermission.deleteMany({
      where: { roleId: (await role("STAFF")).id, permission: { code: revoked } },
    });

    run();

    expect(await permissionsOf("STAFF")).not.toContain(revoked);
  }, 60_000);

  it("grants a permission introduced by a new version to its default roles", async () => {
    // The state before a release that adds this permission: it does not exist yet.
    const added = staffDefaults[1]!;
    await prisma.rolePermission.deleteMany({ where: { permission: { code: added } } });
    await prisma.permission.delete({ where: { code: added } });

    run();

    expect(await permissionsOf("STAFF")).toContain(added);
  }, 60_000);

  it("always restores the full set of the super administrator", async () => {
    const before = await permissionsOf("SUPER_ADMIN");
    await prisma.rolePermission.deleteMany({ where: { roleId: (await role("SUPER_ADMIN")).id } });

    run();

    expect(await permissionsOf("SUPER_ADMIN")).toEqual(before);
  }, 60_000);

  it("restores the defaults only when asked to", async () => {
    run({ SEED_RESET_ROLE_PERMISSIONS: "true" });

    expect(await permissionsOf("STAFF")).toEqual(staffDefaults);
  }, 60_000);

  it("keeps a system setting an administrator changed", async () => {
    await prisma.systemSetting.update({
      where: { key: "organization.name" },
      data: { value: "สำนักวิทยบริการและเทคโนโลยีสารสนเทศ" },
    });

    run();

    const setting = await prisma.systemSetting.findUniqueOrThrow({
      where: { key: "organization.name" },
    });
    expect(setting.value).toBe("สำนักวิทยบริการและเทคโนโลยีสารสนเทศ");
  }, 60_000);

  it("keeps the name and description an administrator gave a role", async () => {
    await prisma.role.update({ where: { code: "STAFF" }, data: { name: "เจ้าหน้าที่ศูนย์" } });

    run();

    expect((await role("STAFF")).name).toBe("เจ้าหน้าที่ศูนย์");
  }, 60_000);

  it("needs no bootstrap password once a super administrator exists", async () => {
    run({ SEED_ADMIN_PASSWORD: "", SEED_ADMIN_USERNAME: "someone-else", SEED_ADMIN_EMAIL: "" });

    expect(await prisma.user.count()).toBe(1);
  }, 60_000);

  it("does not create a second administrator under another name", async () => {
    run({ SEED_ADMIN_USERNAME: "second-admin", SEED_ADMIN_EMAIL: "second@sru.ac.th" });

    expect(await prisma.user.count()).toBe(1);
  }, 60_000);

  it("fails a first release that has no bootstrap password", async () => {
    await clearUsers();

    const result = seed({ SEED_ADMIN_PASSWORD: "" });

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("SEED_ADMIN_PASSWORD");
  }, 60_000);
});
