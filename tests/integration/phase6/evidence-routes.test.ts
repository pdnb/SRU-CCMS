/** Evidence upload and download Route Handlers, with real storage and database. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { MAX_UPLOAD_BYTES } from "@/lib/storage/limits";
import { GET as download } from "@/app/api/workload-evidence/[evidenceId]/route";
import { POST as upload } from "@/app/api/workload-records/[recordId]/evidence/route";
import { pdfBytes } from "../../fixtures/files";
import { seedIdentityData } from "../helpers/seed";
import { createPhase6World, day, type Phase6World } from "../helpers/phase6";
import { resetDatabaseRows } from "../helpers/work";

const session = vi.hoisted(() => ({
  current: null as null | { user: { id: string; sessionVersion: number } },
}));

vi.mock("@/lib/auth/auth", () => ({ auth: async () => session.current }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const HOST = "ccms.example.test";

describe("workload evidence Route Handlers", () => {
  let world: Phase6World;
  let recordId: string;

  const signIn = (userId: string) => {
    session.current = { user: { id: userId, sessionVersion: 0 } };
  };

  const send = (
    options: {
      origin?: string | null;
      bytes?: Uint8Array<ArrayBuffer>;
      name?: string;
      id?: string;
      headers?: Record<string, string>;
    } = {},
  ) => {
    const form = new FormData();
    form.set("file", new File([options.bytes ?? pdfBytes()], options.name ?? "หลักฐาน.pdf"));
    const origin = options.origin === undefined ? `https://${HOST}` : options.origin;
    const id = options.id ?? recordId;

    return upload(
      new Request(`http://internal/api/workload-records/${id}/evidence`, {
        method: "POST",
        body: form,
        headers: { host: HOST, ...(origin ? { origin } : {}), ...options.headers },
      }),
      { params: Promise.resolve({ recordId: id }) },
    );
  };

  const fetchFile = (evidenceId: string) =>
    download(new Request(`http://internal/api/workload-evidence/${evidenceId}`), {
      params: Promise.resolve({ evidenceId }),
    });

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    session.current = null;
    // The period is open; the stored dates do not depend on the real clock.
    world = await createPhase6World();
    recordId = (
      await prisma.workloadRecord.create({
        data: {
          periodId: world.period,
          personnelId: world.staff.personnelId,
          itemId: world.support,
          departmentId: world.departmentA,
          activityDate: day("2026-02-01"),
          title: "ให้บริการ",
          quantity: "1.00",
          categoryName: "ด้าน",
          groupName: "กลุ่ม",
          itemName: "รายการ",
          unitName: "ครั้ง",
          scorePerUnit: "1.00",
          totalScore: "1.00",
        },
      })
    ).id;
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it("stores evidence and returns the same bytes to the verifier", async () => {
    signIn(world.staff.userId);
    const created = await send();
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };

    signIn(world.leader.userId);
    const response = await fetchFile(id);

    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(pdfBytes());
    expect(response.headers.get("content-disposition")).toContain("attachment;");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("requires a session", async () => {
    expect((await send()).status).toBe(401);
    expect((await fetchFile(recordId)).status).toBe(401);
  });

  it.each([[null], ["https://evil.example"]])("rejects the origin %s", async (origin) => {
    signIn(world.staff.userId);

    expect((await send({ origin })).status).toBe(403);
    expect(await prisma.workloadEvidence.count()).toBe(0);
  });

  it("hides records and files from people without access", async () => {
    signIn(world.staff.userId);
    const { id } = (await (await send()).json()) as { id: string };

    signIn(world.colleague.userId);

    expect((await send()).status).toBe(404);
    expect((await fetchFile(id)).status).toBe(404);
  });

  it("lets only the owner attach", async () => {
    signIn(world.head.userId);

    expect((await send()).status).toBe(403);
  });

  it("answers malformed ids like missing ones", async () => {
    signIn(world.staff.userId);

    expect((await send({ id: "not-a-uuid" })).status).toBe(404);
    expect((await fetchFile("not-a-uuid")).status).toBe(404);
  });

  it("rejects oversized and disguised files", async () => {
    signIn(world.staff.userId);

    const declared = await send({
      headers: { "content-length": String(MAX_UPLOAD_BYTES + 1024 * 1024) },
    });
    expect(declared.status).toBe(413);
    const disguised = await send({ bytes: new TextEncoder().encode("MZ"), name: "x.pdf" });
    expect(disguised.status).toBe(400);
    expect(await prisma.workloadEvidence.count()).toBe(0);
  });

  it("enforces the forced password change", async () => {
    await prisma.user.update({
      where: { id: world.staff.userId },
      data: { mustChangePassword: true },
    });
    signIn(world.staff.userId);

    expect((await send()).status).toBe(403);
  });
});
