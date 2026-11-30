/** Queue, job and key names shared by the web application and the worker. */
export const MAIL_QUEUE = "ccms-mail";
export const SCHEDULE_QUEUE = "ccms-schedule";
/** Apart from the other schedules, so a long scan never holds up mail. */
export const RELAY_QUEUE = "ccms-relay";

export const JOBS = {
  deliver: "deliver",
  passwordReset: "password-reset",
  relay: "relay",
  reminders: "reminders",
  cleanup: "cleanup",
} as const;

export const WORKER_HEARTBEAT_KEY = "ccms:worker:heartbeat";
export const HEARTBEAT_TTL_SECONDS = 90;
