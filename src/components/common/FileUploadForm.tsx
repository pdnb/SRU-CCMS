"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button } from "antd";
import { ALLOWED_EXTENSIONS } from "@/lib/security/file-validation";
import { MAX_UPLOAD_BYTES } from "@/lib/storage/limits";
import styles from "./records.module.css";

const LIMIT_MB = MAX_UPLOAD_BYTES / (1024 * 1024);

type Feedback = { type: "success" | "error"; message: string } | null;

/** Uploads through an authorized Route Handler, which re-validates everything. */
export function FileUploadForm({
  endpoint,
  kinds,
}: {
  endpoint: string;
  kinds?: Array<{ value: string; label: string }>;
}) {
  const router = useRouter();
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState(kinds?.[0]?.value ?? "");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const fail = (message: string) => setFeedback({ type: "error", message });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return fail("กรุณาเลือกไฟล์");
    if (file.size > MAX_UPLOAD_BYTES) return fail(`ไฟล์มีขนาดเกิน ${LIMIT_MB} MB`);

    const body = new FormData();
    if (kinds) {
      // The offered kinds can change while the form is open.
      const offered = kinds.some((option) => option.value === kind);
      body.set("kind", offered ? kind : (kinds[0]?.value ?? ""));
    }
    body.set("file", file);
    setPending(true);
    setFeedback(null);

    try {
      const response = await fetch(endpoint, { method: "POST", body });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        return fail(payload?.error?.message ?? "อัปโหลดไม่สำเร็จ");
      }

      if (fileRef.current) fileRef.current.value = "";
      setFeedback({ type: "success", message: "อัปโหลดไฟล์เรียบร้อยแล้ว" });
      router.refresh();
    } catch {
      fail("ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className={styles.form}>
      {feedback ? <Alert type={feedback.type} showIcon message={feedback.message} /> : null}
      {kinds ? (
        <div className={styles.field}>
          <label htmlFor={`${id}-kind`} className={styles.label}>
            ประเภท
          </label>
          <select
            id={`${id}-kind`}
            className={styles.control}
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            {kinds.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className={styles.field}>
        <label htmlFor={`${id}-file`} className={styles.label}>
          ไฟล์
        </label>
        <input
          id={`${id}-file`}
          ref={fileRef}
          type="file"
          accept={ALLOWED_EXTENSIONS.map((extension) => `.${extension}`).join(",")}
        />
        <span className={styles.hint}>
          ไม่เกิน {LIMIT_MB} MB · {ALLOWED_EXTENSIONS.join(", ")}
        </span>
      </div>
      <div>
        <Button htmlType="submit" disabled={pending} aria-busy={pending}>
          {pending ? "กำลังอัปโหลด…" : "อัปโหลด"}
        </Button>
      </div>
    </form>
  );
}
