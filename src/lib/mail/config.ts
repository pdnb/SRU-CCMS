/** SMTP settings from the environment. No `SMTP_HOST` means email is switched off. */
export interface MailConfig {
  host: string;
  port: number;
  /** TLS from the first byte (port 465). Otherwise STARTTLS when offered. */
  secure: boolean;
  auth: { user: string; pass: string } | null;
  from: string;
}

type Source = Record<string, string | undefined>;

const text = (value: string | undefined): string => value?.trim() ?? "";

export function getMailConfig(source: Source = process.env): MailConfig | null {
  const host = text(source.SMTP_HOST);
  if (!host) return null;

  const secure = text(source.SMTP_SECURE) === "true";
  const user = text(source.SMTP_USER);

  return {
    host,
    port: Number(text(source.SMTP_PORT)) || (secure ? 465 : 587),
    secure,
    auth: user ? { user, pass: source.SMTP_PASSWORD ?? "" } : null,
    from: text(source.MAIL_FROM) || "SRU-CCMS <no-reply@localhost>",
  };
}
