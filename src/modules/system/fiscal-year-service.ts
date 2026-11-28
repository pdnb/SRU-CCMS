import "server-only";
import { prisma } from "@/lib/db/prisma";
import { isUniqueError } from "@/lib/db/errors";
import { fiscalYearRange } from "@/modules/system/fiscal-year";
import { AppError } from "@/lib/errors/app-error";
import { writeAudit } from "@/modules/identity/audit-service";
import type { ActorContext } from "@/modules/identity/user-service";
import type { FiscalYearCreateInput } from "@/modules/system/schemas";

export async function listFiscalYears() {
  return prisma.fiscalYear.findMany({ orderBy: { year: "desc" } });
}

export async function getCurrentFiscalYear() {
  return prisma.fiscalYear.findFirst({ where: { isCurrent: true } });
}

export async function createFiscalYear(
  input: FiscalYearCreateInput,
  actor: ActorContext,
): Promise<string> {
  // Dates are never user input: a Thai fiscal year is fixed by its BE year.
  const { startDate, endDate } = fiscalYearRange(input.year);

  const duplicate = await prisma.fiscalYear.findUnique({ where: { year: input.year } });
  if (duplicate) {
    throw new AppError("มีปีงบประมาณนี้อยู่แล้ว", {
      code: "DUPLICATE_FISCAL_YEAR",
      httpStatus: 409,
    });
  }

  try {
    const fiscalYear = await prisma.$transaction(async (tx) => {
      if (input.isCurrent) {
        await tx.fiscalYear.updateMany({ data: { isCurrent: false } });
      }

      const created = await tx.fiscalYear.create({
        data: {
          year: input.year,
          startDate,
          endDate,
          isCurrent: input.isCurrent,
          note: input.note,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.actorUserId,
          action: "system.fiscal_year.created",
          entityType: "fiscal_year",
          entityId: created.id,
          changes: {
            year: created.year,
            startDate: created.startDate.toISOString().slice(0, 10),
            endDate: created.endDate.toISOString().slice(0, 10),
            isCurrent: created.isCurrent,
          },
          ipAddress: actor.ipAddress,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return created;
    });

    return fiscalYear.id;
  } catch (error) {
    if (isUniqueError(error)) {
      throw new AppError("มีปีงบประมาณนี้อยู่แล้ว", {
        code: "DUPLICATE_FISCAL_YEAR",
        httpStatus: 409,
      });
    }
    throw error;
  }
}

export async function setCurrentFiscalYear(
  fiscalYearId: string,
  actor: ActorContext,
): Promise<void> {
  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) {
    throw new AppError("ไม่พบปีงบประมาณที่ระบุ", {
      code: "FISCAL_YEAR_NOT_FOUND",
      httpStatus: 404,
    });
  }

  if (fiscalYear.isClosed) {
    throw new AppError("ไม่สามารถกำหนดปีงบประมาณที่ปิดแล้วเป็นปีปัจจุบันได้", {
      code: "FISCAL_YEAR_CLOSED",
      httpStatus: 400,
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.fiscalYear.updateMany({ data: { isCurrent: false } });
    await tx.fiscalYear.update({ where: { id: fiscalYearId }, data: { isCurrent: true } });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: "system.fiscal_year.current_changed",
        entityType: "fiscal_year",
        entityId: fiscalYearId,
        changes: { year: fiscalYear.year },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}

export async function setFiscalYearClosed(
  fiscalYearId: string,
  isClosed: boolean,
  actor: ActorContext,
): Promise<void> {
  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) {
    throw new AppError("ไม่พบปีงบประมาณที่ระบุ", {
      code: "FISCAL_YEAR_NOT_FOUND",
      httpStatus: 404,
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.fiscalYear.update({
      where: { id: fiscalYearId },
      data: {
        isClosed,
        ...(isClosed && fiscalYear.isCurrent ? { isCurrent: false } : {}),
      },
    });

    await writeAudit(
      {
        actorUserId: actor.actorUserId,
        action: isClosed ? "system.fiscal_year.closed" : "system.fiscal_year.reopened",
        entityType: "fiscal_year",
        entityId: fiscalYearId,
        changes: { year: fiscalYear.year, isClosed },
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });
}
