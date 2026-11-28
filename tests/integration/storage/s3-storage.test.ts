/**
 * Runs against a real S3-compatible server. Skipped unless TEST_S3_ENDPOINT is
 * set (see docs/deployment/local-development.md).
 */
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createS3Storage } from "@/lib/storage/s3-storage";

const endpoint = process.env.TEST_S3_ENDPOINT;
const credentials = {
  accessKeyId: process.env.TEST_S3_ACCESS_KEY_ID ?? "testkey",
  secretAccessKey: process.env.TEST_S3_SECRET_ACCESS_KEY ?? "testsecret123",
};

describe.skipIf(!endpoint)("S3-compatible storage", () => {
  const bucket = `sru-ccms-test-${randomUUID().slice(0, 8)}`;
  const config = {
    driver: "s3" as const,
    bucket,
    region: "us-east-1",
    endpoint,
    forcePathStyle: true,
    credentials,
  };
  const bytes = new TextEncoder().encode("หลักฐานการปฏิบัติงาน");

  beforeAll(async () => {
    const client = new S3Client({ endpoint, region: "us-east-1", forcePathStyle: true, credentials });
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    client.destroy();
  });

  it("stores, reads and removes an object", async () => {
    const storage = createS3Storage(config);
    const key = `tasks/${randomUUID()}/${randomUUID()}.pdf`;

    await storage.put(key, bytes, "application/pdf");
    expect(new Uint8Array(await storage.get(key))).toEqual(bytes);

    await storage.remove(key);
    await expect(storage.get(key)).rejects.toThrow();
  });

  it("fails with wrong credentials", async () => {
    const storage = createS3Storage({
      ...config,
      credentials: { ...credentials, secretAccessKey: "wrong-secret-value" },
    });

    await expect(storage.put("tasks/x/y.txt", bytes, "text/plain")).rejects.toThrow();
  });
});
