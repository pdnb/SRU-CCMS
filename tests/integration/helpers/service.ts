/** Fixtures for Phase 5, built on the Phase 4 organisation world. */
import { prisma } from "@/lib/db/prisma";
import { loadWorkContext } from "@/modules/work-management/work-context-service";
import { actorOf, createWorkWorld, makeUser, type Member, type WorkWorld } from "./work";

export { resetDatabaseRows } from "./work";

export const as = async (userId: string) =>
  [actorOf(userId), await loadWorkContext(userId)] as const;

export interface ServiceWorld extends WorkWorld {
  /** SERVICE_USER with no personnel record. */
  requester: string;
  /** Ticket category handled by department A, team A. */
  category: string;
  /** Ticket category handled by department B. */
  categoryB: string;
  assetCategory: string;
  store: string;
  labRoom: string;
  /** AUDITOR with ALL scope. */
  auditor: Member;
}

export async function createServiceWorld(): Promise<ServiceWorld> {
  const world = await createWorkWorld();

  const requester = await makeUser([["SERVICE_USER", "SELF"]]);
  await prisma.personnel.delete({ where: { id: requester.personnelId } });

  const category = await prisma.ticketCategory.create({
    data: {
      code: "NETWORK",
      name: "เครือข่าย",
      departmentId: world.departmentA,
      teamId: world.teamA,
    },
  });
  const categoryB = await prisma.ticketCategory.create({
    data: { code: "SOFTWARE", name: "ซอฟต์แวร์", departmentId: world.departmentB },
  });
  await prisma.slaPolicy.createMany({
    data: [
      { name: "ปกติ", priority: "NORMAL", responseMinutes: 60, resolutionMinutes: 480 },
      { name: "สูง", priority: "HIGH", responseMinutes: 30, resolutionMinutes: 240 },
      { name: "ต่ำ", priority: "LOW", responseMinutes: 240, resolutionMinutes: 2880 },
    ],
  });
  const assetCategory = await prisma.assetCategory.create({
    data: { code: "COMPUTER", name: "คอมพิวเตอร์" },
  });
  const store = await prisma.assetLocation.create({ data: { code: "STORE", name: "ห้องพัสดุ" } });
  const labRoom = await prisma.assetLocation.create({
    data: { code: "ROOM_301", name: "ห้อง 301", building: "อาคาร ก", floor: "3", room: "301" },
  });

  return {
    ...world,
    requester: requester.userId,
    category: category.id,
    categoryB: categoryB.id,
    assetCategory: assetCategory.id,
    store: store.id,
    labRoom: labRoom.id,
    auditor: await makeUser([["AUDITOR", "ALL"]]),
  };
}

/** Minutes after a fixed Monday morning, for deterministic SLA tests. */
export const minute = (n: number): Date => new Date(Date.UTC(2026, 10, 2, 1, 0) + n * 60_000);
