"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Upload, type UploadFile } from "antd";
import { InboxOutlined } from "@ant-design/icons";
import { SelectControl } from "@/components/common/fields";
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
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [kind, setKind] = useState(kinds?.[0]?.value ?? "");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const fail = (message: string) => setFeedback({ type: "error", message });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = files[0]?.originFileObj;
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

      setFiles([]);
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
      {feedback ? <Alert type={feedback.type} showIcon title={feedback.message} /> : null}
      {kinds ? (
        <div className={styles.field}>
          <label htmlFor={`${id}-kind`} className={styles.label}>
            ประเภท
          </label>
          <SelectControl id={`${id}-kind`} value={kind} onChange={setKind} options={kinds} />
        </div>
      ) : null}
      <div className={styles.field}>
        <label htmlFor={`${id}-file`} className={styles.label}>
          ไฟล์
        </label>
        {/* The file is only picked here; submitting the form sends it. */}
        <Upload.Dragger
          id={`${id}-file`}
          accept={ALLOWED_EXTENSIONS.map((extension) => `.${extension}`).join(",")}
          beforeUpload={() => false}
          maxCount={1}
          fileList={files}
          onChange={({ fileList }) => setFiles(fileList)}
        >
          <InboxOutlined aria-hidden className={styles.dropIcon} />
          <div>ลากไฟล์มาวาง หรือกดเพื่อเลือก</div>
          <div className={styles.hint}>
            ไม่เกิน {LIMIT_MB} MB · {ALLOWED_EXTENSIONS.join(", ")}
          </div>
        </Upload.Dragger>
      </div>
      <div>
        <Button htmlType="submit" disabled={pending} aria-busy={pending}>
          {pending ? "กำลังอัปโหลด…" : "อัปโหลด"}
        </Button>
      </div>
    </form>
  );
}
