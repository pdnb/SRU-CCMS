/** Entry point of the worker process: `pnpm worker`. */
import "dotenv/config";

async function main(): Promise<void> {
  // First, so that unsafe settings stop the worker before it touches a service.
  const { enforcePreflight } = await import("@/lib/deploy/preflight");
  enforcePreflight("worker");

  // Imported after dotenv so environment validation sees the variables.
  const { logger } = await import("@/lib/logger");
  const { getMailConfig } = await import("@/lib/mail/config");
  const { createMailer } = await import("@/lib/mail/mailer");
  const { startWorkerRuntime } = await import("@/worker/runtime");
  const { prisma } = await import("@/lib/db/prisma");
  const { closeRedis } = await import("@/lib/redis/client");

  const config = getMailConfig();
  if (!config) logger.warn("SMTP_HOST is not set: email is disabled");

  const runtime = await startWorkerRuntime({ mailer: config ? createMailer(config) : null });

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, "Worker stopping");
    // A job that never ends must not block the container from stopping.
    const forced = setTimeout(() => process.exit(1), 30_000);
    forced.unref();
    try {
      await runtime.close();
      await Promise.all([prisma.$disconnect(), closeRedis()]);
      process.exit(0);
    } catch (error) {
      logger.error({ err: error }, "Worker did not stop cleanly");
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
  process.on("unhandledRejection", (error) => {
    logger.error({ err: error }, "Unhandled rejection in worker");
  });
}

main().catch((error: unknown) => {
  console.error("Worker failed to start:", error);
  process.exit(1);
});
