export type StorageConfig =
  | { driver: "local"; directory: string }
  | {
      driver: "s3";
      bucket: string;
      region: string;
      endpoint?: string;
      forcePathStyle: boolean;
      /** Omitted to use the AWS default credential chain (e.g. instance role). */
      credentials?: { accessKeyId: string; secretAccessKey: string };
    };

type Source = Readonly<Record<string, string | undefined>>;

export function resolveStorageConfig(source: Source): StorageConfig {
  const value = (name: string) => source[name]?.trim() || undefined;
  const requested = value("STORAGE_DRIVER");

  if (requested && requested !== "local" && requested !== "s3") {
    throw new Error('STORAGE_DRIVER must be "local" or "s3".');
  }

  const driver = requested ?? (value("S3_BUCKET") ? "s3" : undefined);

  if (driver === "s3") {
    const bucket = value("S3_BUCKET");
    if (!bucket) throw new Error("S3_BUCKET is required when using S3 storage.");

    const accessKeyId = value("S3_ACCESS_KEY_ID");
    const secretAccessKey = value("S3_SECRET_ACCESS_KEY");
    if (Boolean(accessKeyId) !== Boolean(secretAccessKey)) {
      throw new Error("S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY must be set together.");
    }

    return {
      driver: "s3",
      bucket,
      region: value("S3_REGION") ?? "us-east-1",
      endpoint: value("S3_ENDPOINT"),
      forcePathStyle: value("S3_FORCE_PATH_STYLE") === "true",
      credentials:
        accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
    };
  }

  // Container disks are discarded on redeploy, so production must opt in.
  if (!driver && source.NODE_ENV === "production") {
    throw new Error(
      "Set STORAGE_DRIVER: configure S3 storage, or choose local with a persistent volume.",
    );
  }

  return { driver: "local", directory: value("STORAGE_LOCAL_DIR") ?? "storage" };
}
