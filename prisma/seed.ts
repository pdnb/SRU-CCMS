import "dotenv/config";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import { createPgAdapter } from "../src/lib/db/adapter";
import { getFiscalYear } from "../src/lib/datetime/fiscal-year";
import { fiscalYearRange } from "../src/modules/system/fiscal-year";
import { hashPassword } from "../src/modules/identity/password";
import { PERMISSIONS } from "../src/modules/identity/permissions";
import { SYSTEM_ROLES } from "../src/modules/identity/roles";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is required to run the seed script.");
}

const prisma = new PrismaClient({ adapter: createPgAdapter(connectionString) });

interface SeedSetting {
  key: string;
  value: string | number;
  description: string;
  isPublic: boolean;
}

const defaultSettings: SeedSetting[] = [
  {
    key: "organization.name",
    value: "ศูนย์คอมพิวเตอร์ มหาวิทยาลัยราชภัฏสุราษฎร์ธานี",
    description: "ชื่อหน่วยงาน (ภาษาไทย) ที่แสดงในระบบ",
    isPublic: true,
  },
  {
    key: "organization.name_en",
    value: "SRU Computer Center",
    description: "Organization name (English)",
    isPublic: true,
  },
  {
    key: "fiscal_year.start_month",
    value: 10,
    description: "เดือนเริ่มต้นปีงบประมาณไทย (1 = มกราคม) — ตามระเบียบราชการคือตุลาคม",
    isPublic: false,
  },
  {
    key: "app.default_locale",
    value: "th-TH",
    description: "ภาษาหลักของระบบ",
    isPublic: false,
  },
];

async function seedSettings(): Promise<void> {
  for (const setting of defaultSettings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      // The value belongs to the installation once the row exists.
      update: {
        description: setting.description,
        isPublic: setting.isPublic,
      },
      create: setting,
    });
  }

  console.log(`Seeded ${defaultSettings.length} system settings.`);
}

interface SeededPermissions {
  ids: Map<string, string>;
  /** Codes that did not exist before this run, i.e. added by this version. */
  added: Set<string>;
}

async function seedPermissions(db: Prisma.TransactionClient): Promise<SeededPermissions> {
  const ids = new Map<string, string>();
  const existing = new Set(
    (await db.permission.findMany({ select: { code: true } })).map((row) => row.code),
  );

  for (const permission of PERMISSIONS) {
    const row = await db.permission.upsert({
      where: { code: permission.code },
      update: {
        name: permission.name,
        description: permission.description,
        module: permission.module,
        action: permission.action,
      },
      create: permission,
      select: { id: true, code: true },
    });

    ids.set(row.code, row.id);
  }

  const added = new Set([...ids.keys()].filter((code) => !existing.has(code)));
  console.log(`Seeded ${ids.size} permissions (${added.size} new).`);
  return { ids, added };
}

/**
 * The seed runs on every release, so it must not undo what administrators
 * changed. Default permissions are linked only to a new role, or when the
 * permission itself is new. SUPER_ADMIN always holds everything.
 */

async function seedRoles(
  db: Prisma.TransactionClient,
  { ids: permissionIds, added }: SeededPermissions,
): Promise<void> {
  const resetRolePermissions = process.env.SEED_RESET_ROLE_PERMISSIONS === "true";
  let linked = 0;

  for (const definition of SYSTEM_ROLES) {
    const existing = await db.role.findUnique({
      where: { code: definition.code },
      select: { id: true },
    });
    const role = await db.role.upsert({
      where: { code: definition.code },
      update: { isSystem: definition.isSystem },
      create: {
        code: definition.code,
        name: definition.name,
        description: definition.description,
        isSystem: definition.isSystem,
      },
      select: { id: true },
    });

    if (resetRolePermissions) {
      await db.rolePermission.deleteMany({ where: { roleId: role.id } });
    }

    const permissionIdsForRole = definition.permissions
      .map((code) => permissionIds.get(code))
      .filter((id): id is string => typeof id === "string");

    if (permissionIdsForRole.length !== definition.permissions.length) {
      throw new Error(`Role ${definition.code} references an unknown permission code.`);
    }

    const linkAll = resetRolePermissions || !existing || definition.code === "SUPER_ADMIN";
    const toLink = linkAll
      ? permissionIdsForRole
      : definition.permissions
          .filter((code) => added.has(code))
          .map((code) => permissionIds.get(code)!);

    const result = await db.rolePermission.createMany({
      data: toLink.map((permissionId) => ({
        roleId: role.id,
        permissionId,
      })),
      skipDuplicates: true,
    });

    linked += result.count;
  }

  console.log(
    `Seeded ${SYSTEM_ROLES.length} roles (${linked} new role-permission links${
      resetRolePermissions ? ", permissions reset" : ""
    }).`,
  );
}

async function seedBootstrapAdmin(permissionIds: Map<string, string>): Promise<void> {
  const username = (process.env.SEED_ADMIN_USERNAME ?? "admin").trim().toLowerCase();
  const email = (process.env.SEED_ADMIN_EMAIL ?? "").trim().toLowerCase() || null;
  const displayName = process.env.SEED_ADMIN_DISPLAY_NAME ?? "ผู้ดูแลระบบสูงสุด";
  const password = process.env.SEED_ADMIN_PASSWORD;

  const existing = await prisma.user.findFirst({
    where: { OR: [{ username }, ...(email ? [{ email }] : [])] },
    select: { id: true },
  });

  // Once any super administrator exists, accounts are managed in the application.
  const administrators = await prisma.userRole.count({ where: { role: { code: "SUPER_ADMIN" } } });
  if (administrators > 0) {
    console.log("A super administrator already exists; no bootstrap account is needed.");
    return;
  }

  if (existing) {
    console.log(`Bootstrap administrator "${username}" already exists; leaving it untouched.`);
    return;
  }

  if (!password) {
    const message = "SEED_ADMIN_PASSWORD is required to create the bootstrap administrator.";
    if (process.env.NODE_ENV === "production") {
      throw new Error(message);
    }
    console.warn(`${message} Skipping administrator seed in development.`);
    return;
  }

  if (password.length < 10) {
    throw new Error("SEED_ADMIN_PASSWORD must be at least 10 characters long.");
  }

  const role = await prisma.role.findUnique({ where: { code: "SUPER_ADMIN" } });
  if (!role) {
    throw new Error("SUPER_ADMIN role is missing; seed roles before the administrator.");
  }

  const passwordHash = await hashPassword(password);

  await prisma.user.create({
    data: {
      username,
      email,
      passwordHash,
      status: "ACTIVE",
      mustChangePassword: true,
      passwordChangedAt: new Date(),
      profile: {
        create: { displayName },
      },
      roles: {
        create: {
          roleId: role.id,
          scope: "ALL",
        },
      },
    },
  });

  console.log(
    `Created bootstrap administrator "${username}" with ${permissionIds.size} available permissions. Change the password after first login.`,
  );
}

async function seedFiscalYears(): Promise<void> {
  const existing = await prisma.fiscalYear.count();

  if (existing > 0) {
    console.log("Fiscal years already configured; leaving them untouched.");
    return;
  }

  const fiscalYearBe = getFiscalYear().beYear;

  await prisma.fiscalYear.create({
    data: {
      year: fiscalYearBe,
      ...fiscalYearRange(fiscalYearBe),
      isCurrent: true,
      note: "สร้างอัตโนมัติโดย seed ตามปีงบประมาณปัจจุบัน",
    },
  });

  console.log(`Seeded current fiscal year ${fiscalYearBe}.`);
}

interface MasterDataSeed {
  code: string;
  name: string;
  description: string;
  isSystem: boolean;
  items: Array<{ code: string; label: string; value?: string; sortOrder: number }>;
}

const masterDataSeeds: MasterDataSeed[] = [
  {
    code: "PERSONNEL_TYPE",
    name: "ประเภทบุคลากร",
    description: "ประเภทการจ้างงานของบุคลากรศูนย์คอมพิวเตอร์",
    isSystem: true,
    items: [
      { code: "CIVIL_SERVANT", label: "ข้าราชการ", sortOrder: 1 },
      { code: "UNIVERSITY_EMPLOYEE", label: "พนักงานมหาวิทยาลัย", sortOrder: 2 },
      { code: "GOVERNMENT_EMPLOYEE", label: "พนักงานราชการ", sortOrder: 3 },
      { code: "CONTRACT", label: "ลูกจ้าง/สัญญาจ้าง", sortOrder: 4 },
    ],
  },
  {
    code: "DEPARTMENT_TYPE",
    name: "ประเภทหน่วยงาน",
    description: "ระดับของหน่วยงานในโครงสร้างองค์กร",
    isSystem: true,
    items: [
      { code: "DIVISION", label: "ฝ่าย", sortOrder: 1 },
      { code: "WORK_UNIT", label: "งาน", sortOrder: 2 },
      { code: "GROUP", label: "กลุ่มงาน", sortOrder: 3 },
      { code: "CENTER", label: "ศูนย์", sortOrder: 0 },
    ],
  },
];

async function seedMasterData(): Promise<void> {
  let createdCategories = 0;
  let createdItems = 0;

  for (const definition of masterDataSeeds) {
    const existingCategory = await prisma.masterDataCategory.findUnique({
      where: { code: definition.code },
      select: { id: true },
    });

    const category =
      existingCategory ??
      (await prisma.masterDataCategory.create({
        data: {
          code: definition.code,
          name: definition.name,
          description: definition.description,
          isSystem: definition.isSystem,
        },
        select: { id: true },
      }));

    if (!existingCategory) {
      createdCategories += 1;
    }

    const result = await prisma.masterDataItem.createMany({
      data: definition.items.map((item) => ({
        categoryId: category.id,
        code: item.code,
        label: item.label,
        value: item.value,
        sortOrder: item.sortOrder,
      })),
      skipDuplicates: true,
    });

    createdItems += result.count;
  }

  console.log(
    `Seeded master data (${createdCategories} categories, ${createdItems} items; existing data untouched).`,
  );
}

/** The default approval workflow; created once and then left to administrators. */
async function seedApprovalWorkflow(): Promise<void> {
  const existing = await prisma.approvalWorkflow.count();

  if (existing > 0) {
    console.log("Approval workflows already configured; leaving them untouched.");
    return;
  }

  await prisma.approvalWorkflow.create({
    data: {
      code: "STANDARD",
      name: "หัวหน้างานตรวจรับ",
      description: "อนุมัติหนึ่งขั้นโดยผู้บังคับบัญชาที่ขอบเขตข้อมูลครอบคลุมงาน",
      isDefault: true,
      steps: {
        create: { stepOrder: 1, name: "หัวหน้างานตรวจรับ", approverType: "SUPERVISOR" },
      },
    },
  });

  console.log("Seeded the default approval workflow.");
}

/**
 * Starting SLA targets (calendar minutes). They are example values: created only
 * when none exist, and meant to be confirmed by the organisation.
 */
const defaultSlaPolicies = [
  { name: "เร่งด่วน", priority: "URGENT", responseMinutes: 30, resolutionMinutes: 240 },
  { name: "สูง", priority: "HIGH", responseMinutes: 60, resolutionMinutes: 480 },
  { name: "ปกติ", priority: "NORMAL", responseMinutes: 240, resolutionMinutes: 4320 },
  { name: "ต่ำ", priority: "LOW", responseMinutes: 480, resolutionMinutes: 10080 },
] as const;

async function seedSlaPolicies(): Promise<void> {
  const existing = await prisma.slaPolicy.count();

  if (existing > 0) {
    console.log("SLA policies already configured; leaving them untouched.");
    return;
  }

  await prisma.slaPolicy.createMany({ data: [...defaultSlaPolicies] });
  console.log(`Seeded ${defaultSlaPolicies.length} default SLA policies.`);
}

/**
 * The standard expenditure categories of Thai government budgets; created only
 * when none exist, then left to administrators. Workload criteria are not seeded
 * because they are specific to the university's regulations.
 */
const defaultBudgetCategories = [
  { code: "PERSONNEL", name: "งบบุคลากร", sortOrder: 1 },
  { code: "OPERATING", name: "งบดำเนินงาน", sortOrder: 2 },
  { code: "INVESTMENT", name: "งบลงทุน", sortOrder: 3 },
  { code: "SUBSIDY", name: "งบเงินอุดหนุน", sortOrder: 4 },
  { code: "OTHER_EXPENSE", name: "งบรายจ่ายอื่น", sortOrder: 5 },
];

async function seedBudgetCategories(): Promise<void> {
  const existing = await prisma.budgetCategory.count();

  if (existing > 0) {
    console.log("Budget categories already configured; leaving them untouched.");
    return;
  }

  await prisma.budgetCategory.createMany({ data: defaultBudgetCategories });
  console.log(`Seeded ${defaultBudgetCategories.length} default budget categories.`);
}

async function main(): Promise<void> {
  await seedSettings();
  // Together: a permission left unlinked by a failed run would never count as new again.
  const permissionIds = await prisma.$transaction(
    async (tx) => {
      const permissions = await seedPermissions(tx);
      await seedRoles(tx, permissions);
      return permissions.ids;
    },
    { timeout: 120_000 },
  );
  await seedBootstrapAdmin(permissionIds);
  await seedFiscalYears();
  await seedMasterData();
  await seedApprovalWorkflow();
  await seedSlaPolicies();
  await seedBudgetCategories();
}

main()
  .catch((error: unknown) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
