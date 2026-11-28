/** Upload and download Route Handlers, with real storage and database. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { MAX_UPLOAD_BYTES } from "@/lib/storage/limits";
import { GET as download } from "@/app/api/attachments/[attachmentId]/route";
import { POST as upload } from "@/app/api/tasks/[taskId]/attachments/route";
import { pdfBytes } from "../../fixtures/files";
import { seedIdentityData } from "../helpers/seed";
import { createWorkWorld, resetDatabaseRows, type WorkWorld } from "../helpers/work";
import { newTask } from "../helpers/work-flows";

const session = vi.hoisted(() => ({
  current: null as null | { user: { id: string; sessionVersion: number } },
}));

vi.mock("@/lib/auth/auth", () => ({ auth: async () => session.current }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const HOST = "ccms.example.test";

describe("attachment Route Handlers", () => {
  let world: WorkWorld;
  let taskId: string;

  const signIn = (userId: string) => {
    session.current = { user: { id: userId, sessionVersion: 0 } };
  };

  const send = (
    options: {
      origin?: string | null;
      bytes?: Uint8Array<ArrayBuffer>;
      name?: string;
      kind?: string;
      id?: string;
      headers?: Record<string, string>;
    } = {},
  ) => {
    const form = new FormData();
    form.set("kind", options.kind ?? "EVIDENCE");
    form.set("file", new File([options.bytes ?? pdfBytes()], options.name ?? "ผล ทดสอบ.pdf"));
    const origin = options.origin === undefined ? `https://${HOST}` : options.origin;
    const id = options.id ?? taskId;

    return upload(
      new Request(`http://internal/api/tasks/${id}/attachments`, {
        method: "POST",
        body: form,
        headers: { host: HOST, ...(origin ? { origin } : {}), ...options.headers },
      }),
      { params: Promise.resolve({ taskId: id }) },
    );
  };

  const fetchFile = (attachmentId: string) =>
    download(new Request(`http://internal/api/attachments/${attachmentId}`), {
      params: Promise.resolve({ attachmentId }),
    });

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    session.current = null;
    world = await createWorkWorld();
    taskId = await newTask(world);
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it("uploads and returns the identical bytes as a safe download", async () => {
    signIn(world.staff.userId);

    const created = await send();
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };

    const response = await fetchFile(id);
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(pdfBytes());
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="download.pdf"; filename*=UTF-8''${encodeURIComponent("ผล ทดสอบ.pdf")}`,
    );
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("content-security-policy")).toContain("sandbox");
  });

  it("requires a session for both directions", async () => {
    expect((await send()).status).toBe(401);
    expect((await fetchFile(world.workflowId)).status).toBe(401);
  });

  it.each([null, "https://evil.example.test", "null"])(
    "refuses a cross-site upload with origin %s",
    async (origin) => {
      signIn(world.staff.userId);

      const response = await send({ origin });

      expect(response.status).toBe(403);
      expect(await prisma.attachment.count()).toBe(0);
    },
  );

  it("accepts the public host forwarded by the reverse proxy", async () => {
    signIn(world.staff.userId);

    const response = await send({
      origin: "https://ccms.sru.ac.th",
      headers: { "x-forwarded-host": "ccms.sru.ac.th" },
    });

    expect(response.status).toBe(201);
  });

  it("rejects oversized and disallowed files with a clear status", async () => {
    signIn(world.staff.userId);
    const huge = new Uint8Array(MAX_UPLOAD_BYTES + 100_000);
    huge.set(pdfBytes());

    expect((await send({ bytes: huge })).status).toBe(413);
    expect((await send({ name: "x.exe" })).status).toBe(400);
    expect((await send({ kind: "SECRET" })).status).toBe(400);
    expect(await prisma.attachment.count()).toBe(0);
  });

  it("answers 404 to people without access and for malformed ids", async () => {
    signIn(world.staff.userId);
    const { id } = (await (await send()).json()) as { id: string };

    expect((await send({ id: "not-a-uuid" })).status).toBe(404);
    expect((await fetchFile("not-a-uuid")).status).toBe(404);
    signIn(world.outsider.userId);
    expect((await fetchFile(id)).status).toBe(404);
    expect((await send()).status).toBe(404);
  });

  it("blocks accounts that still have to change their password", async () => {
    signIn(world.staff.userId);
    await prisma.user.update({
      where: { id: world.staff.userId },
      data: { mustChangePassword: true },
    });

    expect((await send()).status).toBe(403);
  });
});
