import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveStorageConfig } from "@/lib/storage/config";
import { createLocalStorage } from "@/lib/storage/local-storage";

describe("resolveStorageConfig", () => {
  const s3 = { S3_BUCKET: "evidence", S3_REGION: "ap-southeast-1" };

  it("uses a local directory by default outside production", () => {
    expect(resolveStorageConfig({ NODE_ENV: "development" })).toMatchObject({
      driver: "local",
      directory: "storage",
    });
  });

  it("selects S3 when a bucket is configured", () => {
    expect(resolveStorageConfig({ NODE_ENV: "production", ...s3 })).toMatchObject({
      driver: "s3",
      bucket: "evidence",
      region: "ap-southeast-1",
      forcePathStyle: false,
    });
  });

  it("refuses to fall back to container disk in production", () => {
    expect(() => resolveStorageConfig({ NODE_ENV: "production" })).toThrow(/STORAGE_DRIVER/);
  });

  it("allows local storage in production only when chosen explicitly", () => {
    expect(
      resolveStorageConfig({
        NODE_ENV: "production",
        STORAGE_DRIVER: "local",
        STORAGE_LOCAL_DIR: "/data/files",
      }),
    ).toMatchObject({ driver: "local", directory: "/data/files" });
  });

  it("rejects an S3 driver without a bucket or with half the credentials", () => {
    expect(() => resolveStorageConfig({ NODE_ENV: "test", STORAGE_DRIVER: "s3" })).toThrow(
      /S3_BUCKET/,
    );
    expect(() =>
      resolveStorageConfig({ NODE_ENV: "test", ...s3, S3_ACCESS_KEY_ID: "only-id" }),
    ).toThrow(/S3_SECRET_ACCESS_KEY/);
  });
});

describe("local storage", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), "sru-storage-"));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  const bytes = new TextEncoder().encode("หลักฐาน");

  it("stores, reads and removes an object", async () => {
    const storage = createLocalStorage(directory);
    await storage.put("tasks/abc/file-1.pdf", bytes, "application/pdf");

    expect(new Uint8Array(await storage.get("tasks/abc/file-1.pdf"))).toEqual(bytes);

    await storage.remove("tasks/abc/file-1.pdf");
    await expect(storage.get("tasks/abc/file-1.pdf")).rejects.toThrow();
  });

  it("never overwrites an existing object", async () => {
    const storage = createLocalStorage(directory);
    await storage.put("a/b.txt", bytes, "text/plain");

    await expect(storage.put("a/b.txt", bytes, "text/plain")).rejects.toThrow();
  });

  it.each(["../escape.txt", "a/../../escape.txt", "/etc/passwd", "C:\\temp\\x", "a//b", ""])(
    "refuses the unsafe key %j",
    async (key) => {
      const storage = createLocalStorage(directory);

      await expect(storage.put(key, bytes, "text/plain")).rejects.toThrow(/storage key/i);
      expect(await readdir(directory)).toEqual([]);
    },
  );
});
