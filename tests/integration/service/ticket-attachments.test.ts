/** Ticket upload and download Route Handlers, with real storage and database. */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { MAX_UPLOAD_BYTES } from "@/lib/storage/limits";
import { GET as download } from "@/app/api/ticket-attachments/[attachmentId]/route";
import { POST as upload } from "@/app/api/tickets/[ticketId]/attachments/route";
import { deleteTicketAttachment } from "@/modules/helpdesk/attachment-service";
import { assignTicket, cancelTicket, createTicket } from "@/modules/helpdesk/ticket-service";
import { pdfBytes } from "../../fixtures/files";
import { seedIdentityData } from "../helpers/seed";
import { as, createServiceWorld, resetDatabaseRows, type ServiceWorld } from "../helpers/service";
import { makeUser } from "../helpers/work";

const session = vi.hoisted(() => ({
  current: null as null | { user: { id: string; sessionVersion: number } },
}));

vi.mock("@/lib/auth/auth", () => ({ auth: async () => session.current }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const HOST = "ccms.example.test";

describe("ticket attachment Route Handlers", () => {
  let world: ServiceWorld;
  let ticketId: string;

  const signIn = (userId: string) => {
    session.current = { user: { id: userId, sessionVersion: 0 } };
  };

  const send = (
    options: { origin?: string; bytes?: Uint8Array<ArrayBuffer>; name?: string; id?: string } = {},
  ) => {
    const form = new FormData();
    form.set("file", new File([options.bytes ?? pdfBytes()], options.name ?? "หน้าจอ ผิดพลาด.pdf"));
    const id = options.id ?? ticketId;

    return upload(
      new Request(`http://internal/api/tickets/${id}/attachments`, {
        method: "POST",
        body: form,
        headers: { host: HOST, origin: options.origin ?? `https://${HOST}` },
      }),
      { params: Promise.resolve({ ticketId: id }) },
    );
  };

  const fetchFile = (attachmentId: string) =>
    download(new Request(`http://internal/api/ticket-attachments/${attachmentId}`), {
      params: Promise.resolve({ attachmentId }),
    });

  const uploaded = async () => {
    signIn(world.requester);
    const response = await send();
    return ((await response.json()) as { id: string }).id;
  };

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    session.current = null;
    world = await createServiceWorld();
    ticketId = await createTicket(
      {
        title: "ระบบแจ้งข้อผิดพลาด",
        description: "แนบภาพหน้าจอ",
        categoryId: world.category,
        priority: "NORMAL",
      },
      ...(await as(world.requester)),
    );
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it("lets the requester upload and download identical bytes safely", async () => {
    const id = await uploaded();
    const response = await fetchFile(id);

    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(pdfBytes());
    expect(response.headers.get("content-disposition")).toContain("attachment; filename=");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
    const row = await prisma.ticketAttachment.findUniqueOrThrow({ where: { id } });
    expect(row.storageKey).toMatch(new RegExp(`^tickets/${ticketId}/[0-9a-f-]{36}\\.pdf$`));
  });

  it("answers 401 without a session and 403 from another origin", async () => {
    expect((await send()).status).toBe(401);
    signIn(world.requester);
    expect((await send({ origin: "https://evil.example" })).status).toBe(403);
    await expect(prisma.ticketAttachment.count()).resolves.toBe(0);
  });

  it("hides the ticket and its files from unrelated users", async () => {
    const id = await uploaded();
    const other = await makeUser([["SERVICE_USER", "SELF"]]);
    signIn(other.userId);

    expect((await fetchFile(id)).status).toBe(404);
    expect((await send()).status).toBe(404);
  });

  it("lets a read-only auditor download but not upload", async () => {
    const id = await uploaded();
    signIn(world.auditor.userId);

    expect((await fetchFile(id)).status).toBe(200);
    expect((await send()).status).toBe(403);
  });

  it("lets the assignee attach files", async () => {
    await assignTicket(
      ticketId,
      { personnelId: world.staff.personnelId },
      ...(await as(world.leader.userId)),
    );
    signIn(world.staff.userId);

    expect((await send()).status).toBe(201);
  });

  it("validates content and size", async () => {
    signIn(world.requester);

    expect((await send({ name: "fake.png" })).status).toBe(400);
    expect((await send({ name: "run.exe" })).status).toBe(400);
    expect((await send({ bytes: new Uint8Array(MAX_UPLOAD_BYTES + 70_000) })).status).toBe(413);
  });

  it("refuses to serve a file whose stored bytes changed", async () => {
    const id = await uploaded();
    const row = await prisma.ticketAttachment.findUniqueOrThrow({ where: { id } });
    // The driver never overwrites, so tamper with the object on disk.
    await writeFile(path.join(process.env.STORAGE_LOCAL_DIR!, row.storageKey), "%PDF-แก้ไข");

    expect((await fetchFile(id)).status).toBe(500);
  });

  it("soft deletes, and freezes files once the ticket is finished", async () => {
    const first = await uploaded();
    const second = await uploaded();
    const requester = await as(world.requester);

    await deleteTicketAttachment(first, ...requester);
    expect((await fetchFile(first)).status).toBe(404);
    await expect(
      prisma.ticketAttachment.findUniqueOrThrow({ where: { id: first } }),
    ).resolves.toMatchObject({ deletedById: world.requester });

    await cancelTicket(ticketId, "ไม่ต้องการแล้ว", ...requester);
    await expect(deleteTicketAttachment(second, ...requester)).rejects.toMatchObject({
      code: "TICKET_CLOSED",
    });
    expect((await send()).status).toBe(409);
  });
});
