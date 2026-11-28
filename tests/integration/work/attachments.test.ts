/** Evidence attachments against PostgreSQL and a real (temporary) file store. */
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { createLocalStorage } from "@/lib/storage/local-storage";
import type { ObjectStorage } from "@/lib/storage/types";
import {
  deleteAttachment,
  openAttachment,
  uploadAttachment,
} from "@/modules/work-management/attachment-service";
import { startTask, submitTask } from "@/modules/work-management/task-execution-service";
import { pdfBytes } from "../../fixtures/files";
import { seedIdentityData } from "../helpers/seed";
import { createWorkWorld, resetDatabaseRows, type WorkWorld } from "../helpers/work";
import { as, decide, newTask, taskRow } from "../helpers/work-flows";

describe("task evidence attachments", () => {
  let world: WorkWorld;
  let taskId: string;
  let directory: string;
  let storage: ObjectStorage;

  const upload = async (
    userId: string,
    kind: "EVIDENCE" | "GENERAL" = "EVIDENCE",
    fileName = "หลักฐาน.pdf",
    bytes = pdfBytes(),
    store: ObjectStorage = storage,
  ) => uploadAttachment(taskId, { kind, fileName, bytes }, ...(await as(userId)), store);

  const storedFiles = async () =>
    (await readdir(directory, { recursive: true, withFileTypes: true })).filter((entry) =>
      entry.isFile(),
    );

  beforeAll(async () => {
    await seedIdentityData();
  });

  beforeEach(async () => {
    world = await createWorkWorld();
    directory = await mkdtemp(path.join(os.tmpdir(), "sru-attach-"));
    storage = createLocalStorage(directory);
    taskId = await newTask(world, { minEvidenceCount: 1 });
    await startTask(taskId, ...(await as(world.staff.userId)));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  afterAll(async () => {
    await resetDatabaseRows();
    await prisma.$disconnect();
  });

  it("stores the file under a random key with type, size and checksum", async () => {
    const id = await upload(world.staff.userId, "EVIDENCE", "../../ผลทดสอบ.pdf");

    const row = await prisma.attachment.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({
      originalName: "ผลทดสอบ.pdf",
      mimeType: "application/pdf",
      sizeBytes: pdfBytes().length,
      uploadedById: world.staff.userId,
    });
    expect(row.storageKey).toMatch(new RegExp(`^tasks/${taskId}/[0-9a-f-]{36}\\.pdf$`));
    expect(row.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(
      await prisma.auditLog.count({
        where: { entityId: taskId, action: "work.task.attachment_added" },
      }),
    ).toBe(1);
  });

  it("requires the configured number of evidence files before submission", async () => {
    const submit = async () => submitTask(taskId, {}, ...(await as(world.staff.userId)));
    await upload(world.staff.userId, "GENERAL");

    await expect(submit()).rejects.toMatchObject({ code: "EVIDENCE_REQUIRED" });

    await upload(world.staff.userId);
    await submit();
    expect((await taskRow(taskId)).status).toBe("SUBMITTED");
  });

  it("does not submit or complete a task just because evidence arrived", async () => {
    await upload(world.staff.userId);

    expect(await taskRow(taskId)).toMatchObject({ status: "IN_PROGRESS", completedAt: null });
  });

  it("freezes evidence during review and after completion, but keeps it downloadable", async () => {
    const id = await upload(world.staff.userId);
    await submitTask(taskId, {}, ...(await as(world.staff.userId)));
    const frozen = async () => {
      await expect(upload(world.staff.userId)).rejects.toMatchObject({ code: "TASK_LOCKED" });
      await expect(deleteAttachment(id, ...(await as(world.staff.userId)))).rejects.toMatchObject({
        code: "TASK_LOCKED",
      });
    };

    await frozen();
    await decide(taskId, world.head.userId);
    await frozen();

    const file = await openAttachment(id, (await as(world.head.userId))[1], storage);
    expect(file).toMatchObject({ fileName: "หลักฐาน.pdf", mimeType: "application/pdf" });
    expect(new Uint8Array(file.bytes)).toEqual(pdfBytes());
  });

  it("only takes evidence from assignees, while managers may add reference files", async () => {
    await expect(upload(world.head.userId, "EVIDENCE")).rejects.toMatchObject({
      httpStatus: 403,
    });
    await expect(upload(world.head.userId, "GENERAL")).resolves.toEqual(expect.any(String));
    await expect(upload(world.colleague.userId)).rejects.toMatchObject({
      code: "TASK_NOT_FOUND",
    });
  });

  it("hides files from people who cannot see the task", async () => {
    const id = await upload(world.staff.userId);

    for (const userId of [world.outsider.userId, world.colleague.userId]) {
      await expect(openAttachment(id, (await as(userId))[1], storage)).rejects.toMatchObject({
        code: "ATTACHMENT_NOT_FOUND",
      });
    }
  });

  it("soft deletes for the uploader or a manager and keeps the stored object", async () => {
    const id = await upload(world.staff.userId);

    await expect(deleteAttachment(id, ...(await as(world.colleague.userId)))).rejects.toMatchObject(
      { httpStatus: 404 },
    );
    await deleteAttachment(id, ...(await as(world.head.userId)));

    expect(await prisma.attachment.findUniqueOrThrow({ where: { id } })).toMatchObject({
      deletedById: world.head.userId,
    });
    expect(await storedFiles()).toHaveLength(1);
    await expect(
      openAttachment(id, (await as(world.head.userId))[1], storage),
    ).rejects.toMatchObject({ code: "ATTACHMENT_NOT_FOUND" });
    await expect(submitTask(taskId, {}, ...(await as(world.staff.userId)))).rejects.toMatchObject({
      code: "EVIDENCE_REQUIRED",
    });
  });

  it("detects a stored file that no longer matches its checksum", async () => {
    const id = await upload(world.staff.userId);
    const row = await prisma.attachment.findUniqueOrThrow({ where: { id } });
    await writeFile(path.join(directory, row.storageKey), "ถูกแก้ไข");

    await expect(
      openAttachment(id, (await as(world.staff.userId))[1], storage),
    ).rejects.toMatchObject({ code: "ATTACHMENT_CORRUPTED" });
  });

  it("writes nothing for a rejected file or an unauthorized uploader", async () => {
    await expect(upload(world.staff.userId, "EVIDENCE", "virus.exe")).rejects.toMatchObject({
      code: "FILE_TYPE_NOT_ALLOWED",
    });
    await expect(upload(world.outsider.userId)).rejects.toMatchObject({ httpStatus: 404 });

    expect(await prisma.attachment.count()).toBe(0);
    expect(await storedFiles()).toHaveLength(0);
  });

  it("removes the stored object when the record cannot be saved", async () => {
    // The task is submitted by another request while the file is being stored.
    await upload(world.staff.userId);
    const racing: ObjectStorage = {
      ...storage,
      async put(key, bytes, type) {
        await storage.put(key, bytes, type);
        await submitTask(taskId, {}, ...(await as(world.staff.userId)));
      },
    };

    await expect(
      upload(world.staff.userId, "EVIDENCE", "ช้าไป.pdf", pdfBytes("late"), racing),
    ).rejects.toMatchObject({ code: "TASK_LOCKED" });

    expect(await prisma.attachment.count()).toBe(1);
    expect(await storedFiles()).toHaveLength(1);
  });

  it("leaves no record when storage is unavailable", async () => {
    const broken: ObjectStorage = {
      ...storage,
      put: async () => {
        throw new Error("storage down");
      },
    };

    await expect(
      upload(world.staff.userId, "EVIDENCE", "a.pdf", pdfBytes(), broken),
    ).rejects.toThrow("storage down");
    expect(await prisma.attachment.count()).toBe(0);
  });
});
