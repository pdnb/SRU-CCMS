/** Fixtures for Phase 6, built on the Phase 4 organisation world. */
import { prisma } from "@/lib/db/prisma";
import { loadWorkContext } from "@/modules/work-management/work-context-service";
import { actorOf, createWorkWorld, day, makeUser, type Member, type WorkWorld } from "./work";

export { day } from "./work";

export const as = async (userId: string) =>
  [actorOf(userId), await loadWorkContext(userId)] as const;

/** A fixed "today" inside fiscal year 2569 (1 Oct 2025 – 30 Sep 2026). */
export const TODAY = day("2026-03-15");

/** A user holding one administrator-defined role with exactly these permissions. */
export async function makeCustomUser(
  code: string,
  permissions: string[],
  scope: "ALL" | "DEPARTMENT",
  departmentId: string,
): Promise<Member> {
  const rows = await prisma.permission.findMany({ where: { code: { in: permissions } } });
  await prisma.role.deleteMany({ where: { code } });
  await prisma.role.create({
    data: {
      code,
      name: code,
      permissions: { create: rows.map((row) => ({ permissionId: row.id })) },
    },
  });
  return makeUser([[code, scope]], { departmentId });
}

export interface Phase6World extends WorkWorld {
  fiscalYear: string;
  /** Budget category. */
  operating: string;
  investment: string;
  /** Project of department A. */
  project: string;
  /** Project of department B. */
  projectB: string;
  /** Workload item: 2.50 per unit, no evidence required. */
  teaching: string;
  /** Workload item: 1.00 per unit, needs one evidence file. */
  support: string;
  /** Open period covering 1 Oct 2025 – 31 Mar 2026. */
  period: string;
  auditor: Member;
}

export async function createPhase6World(
  options: { fiscalYear?: { year: number; startDate: Date; endDate: Date } } = {},
): Promise<Phase6World> {
  const world = await createWorkWorld();
  const year = options.fiscalYear ?? {
    year: 2569,
    startDate: day("2025-10-01"),
    endDate: day("2026-09-30"),
  };
  const fiscalYear = await prisma.fiscalYear.create({ data: { ...year, isCurrent: true } });

  const [operating, investment] = await Promise.all(
    [
      { code: "OPERATING", name: "งบดำเนินงาน" },
      { code: "INVESTMENT", name: "งบลงทุน" },
    ].map((data) => prisma.budgetCategory.create({ data })),
  );

  const makeProject = (code: string, departmentId: string) =>
    prisma.project.create({
      data: {
        code,
        name: `โครงการ ${code}`,
        departmentId,
        status: "ACTIVE",
        createdById: world.admin,
      },
    });
  const project = await makeProject("PRJ_A", world.departmentA);
  const projectB = await makeProject("PRJ_B", world.departmentB);

  const group = await prisma.workloadGroup.create({
    data: {
      code: "SERVICE_GROUP",
      name: "งานบริการ",
      category: { create: { code: "SERVICE", name: "ด้านบริการ" } },
    },
  });
  const teaching = await prisma.workloadItem.create({
    data: {
      groupId: group.id,
      code: "TRAINING",
      name: "เป็นวิทยากรอบรม",
      unitName: "ชั่วโมง",
      scorePerUnit: "2.50",
    },
  });
  const support = await prisma.workloadItem.create({
    data: {
      groupId: group.id,
      code: "SUPPORT",
      name: "ให้บริการนอกเวลา",
      unitName: "ครั้ง",
      scorePerUnit: "1.00",
      minEvidenceCount: 1,
    },
  });
  const period = await prisma.workloadPeriod.create({
    data: {
      code: "FY69_H1",
      name: "รอบ 1/2569",
      fiscalYearId: fiscalYear.id,
      startDate: year.startDate,
      endDate: options.fiscalYear ? year.endDate : day("2026-03-31"),
      status: "OPEN",
    },
  });

  return {
    ...world,
    fiscalYear: fiscalYear.id,
    operating: operating!.id,
    investment: investment!.id,
    project: project.id,
    projectB: projectB.id,
    teaching: teaching.id,
    support: support.id,
    period: period.id,
    auditor: await makeUser([["AUDITOR", "ALL"]]),
  };
}
