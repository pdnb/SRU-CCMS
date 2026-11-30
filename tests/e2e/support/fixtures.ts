/** Master data a real installation would already have. Records come from the UI. */
import { hashPassword } from "@/modules/identity/password";
import { prisma } from "@/lib/db/prisma";
import { todayInBangkok } from "@/lib/datetime/date-only";
import { getFiscalYear } from "@/lib/datetime/fiscal-year";
import { fiscalYearRange } from "@/modules/system/fiscal-year";
import { emailOf, PASSWORD, USERS } from "./env";

export async function createFixtures(): Promise<void> {
  const passwordHash = await hashPassword(PASSWORD);
  const today = todayInBangkok();

  await prisma.user.update({
    where: { username: USERS.admin },
    data: { mustChangePassword: false },
  });

  const department = await prisma.department.create({
    data: { code: "NET", name: "งานเครือข่ายและระบบ" },
  });

  async function person(
    username: string,
    role: string,
    scope: "SELF" | "DEPARTMENT",
    name: string,
    employeeCode: string | null,
  ) {
    const { id: roleId } = await prisma.role.findUniqueOrThrow({ where: { code: role } });
    await prisma.user.create({
      data: {
        username,
        email: emailOf(username),
        passwordHash,
        profile: { create: { displayName: name } },
        roles: { create: { roleId, scope } },
        personnel: employeeCode
          ? {
              create: {
                employeeCode,
                firstName: name,
                lastName: "ทดสอบ",
                displayName: name,
                assignments: {
                  create: { departmentId: department.id, startDate: new Date("2020-01-01") },
                },
              },
            }
          : undefined,
      },
    });
  }

  await person(USERS.head, "DEPARTMENT_HEAD", "DEPARTMENT", "สมชาย หัวหน้างาน", "E-100");
  await person(USERS.staff, "STAFF", "SELF", "สมหญิง ใจดี", "E-101");
  await person(USERS.requester, "SERVICE_USER", "SELF", "มานี ผู้แจ้ง", null);
  await person(USERS.resetter, "SERVICE_USER", "SELF", "ปิติ ลืมรหัส", null);

  await prisma.ticketCategory.create({
    data: { code: "NETWORK", name: "เครือข่าย", departmentId: department.id },
  });

  const year = getFiscalYear().beYear;
  const range = fiscalYearRange(year);
  const fiscalYear =
    (await prisma.fiscalYear.findUnique({ where: { year } })) ??
    (await prisma.fiscalYear.create({ data: { year, ...range, isCurrent: true } }));

  await prisma.workloadItem.create({
    data: {
      code: "TRAINING",
      name: "เป็นวิทยากรอบรม",
      unitName: "ชั่วโมง",
      scorePerUnit: "2.50",
      group: {
        create: {
          code: "SERVICE_GROUP",
          name: "งานบริการ",
          category: { create: { code: "SERVICE", name: "ด้านบริการ" } },
        },
      },
    },
  });
  await prisma.workloadPeriod.create({
    data: {
      code: "E2E_PERIOD",
      name: "รอบประเมินทดสอบ",
      fiscalYearId: fiscalYear.id,
      startDate: fiscalYear.startDate,
      endDate: today > fiscalYear.endDate ? today : fiscalYear.endDate,
      status: "OPEN",
    },
  });
}
