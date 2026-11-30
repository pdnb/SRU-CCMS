/** What the web application puts on a queue. */
import "server-only";
import { Queue } from "bullmq";
import { JOBS, MAIL_QUEUE } from "@/lib/queue/names";
import { ensureRedisReady, getRedis } from "@/lib/redis/client";
import { seal } from "@/lib/security/seal";

export interface PasswordResetMail {
  to: string;
  /** Contains the one-time token, so it only ever travels sealed. */
  url: string;
  expiresAt: string;
}

/** Fails quickly when Redis is unavailable instead of holding the request. */
export async function enqueuePasswordResetMail(mail: PasswordResetMail): Promise<void> {
  const redis = getRedis();
  await ensureRedisReady(redis);

  // The queue borrows the shared connection, so it is not closed here.
  const queue = new Queue(MAIL_QUEUE, { connection: redis });
  await queue.add(
    JOBS.passwordReset,
    { sealed: seal(mail) },
    {
      attempts: 5,
      backoff: { type: "exponential", delay: 30_000 },
      removeOnComplete: true,
      removeOnFail: true,
    },
  );
}
