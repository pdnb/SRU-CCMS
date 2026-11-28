import "server-only";
import { resolveStorageConfig } from "@/lib/storage/config";
import { createLocalStorage } from "@/lib/storage/local-storage";
import { createS3Storage } from "@/lib/storage/s3-storage";
import type { ObjectStorage } from "@/lib/storage/types";

export type { ObjectStorage } from "@/lib/storage/types";

let instance: ObjectStorage | null = null;

/** Lazy so that `next build` needs no storage configuration. */
export function getStorage(): ObjectStorage {
  if (!instance) {
    const config = resolveStorageConfig(process.env);
    instance = config.driver === "s3" ? createS3Storage(config) : createLocalStorage(config.directory);
  }
  return instance;
}
