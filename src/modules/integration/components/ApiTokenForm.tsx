"use client";

import { useState } from "react";
import { Alert, Typography } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { CheckField, CheckGroup, SelectField, TextField } from "@/components/common/fields";
import styles from "@/components/common/records.module.css";
import type { ServerAction } from "@/components/common/useAction";
import { createApiTokenAction } from "@/modules/integration/actions/token-actions";
import { API_SCOPES, API_SCOPE_LABELS, MAX_TOKEN_DAYS } from "@/modules/integration/scopes";

/** Issues a token and shows it exactly once. */
export function ApiTokenForm({ owners }: { owners: Array<{ value: string; label: string }> }) {
  // Kept on the page, not in a passing message: it has to be copied.
  const [secret, setSecret] = useState<string>();

  const issue: ServerAction = async (previous, data) => {
    const next = await createApiTokenAction(previous, data);
    setSecret(next.secret);
    return next;
  };

  return (
    <div>
      {secret ? (
        <Alert
          type="warning"
          showIcon
          title="คัดลอกโทเค็นตอนนี้ ระบบจะไม่แสดงอีก"
          description={
            <Typography.Text code copyable data-testid="api-token-secret">
              {secret}
            </Typography.Text>
          }
        />
      ) : null}
      <ActionForm action={issue} submitLabel="ออกโทเค็น" className={styles.form}>
        <div className={styles.grid}>
          <TextField id="token-name" name="name" label="ชื่อระบบที่ใช้" required maxLength={100} />
          <SelectField
            id="token-owner"
            name="userId"
            label="บัญชีเจ้าของ (กำหนดสิทธิ์ของโทเค็น)"
            required
            emptyLabel="— เลือกบัญชี —"
            options={owners}
          />
          <TextField
            id="token-days"
            name="expiresInDays"
            label="อายุ (วัน)"
            type="number"
            min={1}
            max={MAX_TOKEN_DAYS}
            defaultValue={90}
            required
          />
        </div>
        <CheckGroup label="ขอบเขตการใช้งาน">
          {API_SCOPES.map((scope) => (
            <CheckField
              key={scope}
              name="scopes"
              value={scope}
              label={`${API_SCOPE_LABELS[scope]} (${scope})`}
            />
          ))}
        </CheckGroup>
      </ActionForm>
    </div>
  );
}
