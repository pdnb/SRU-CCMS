"use client";

import { startTransition, useActionState } from "react";
import { Alert, Button, Typography } from "antd";
import { CheckField, SelectField, TextField } from "@/components/common/fields";
import { FormFeedback } from "@/components/common/FormFeedback";
import styles from "@/components/common/records.module.css";
import { initialActionState } from "@/modules/identity/action-state";
import { createApiTokenAction } from "@/modules/integration/actions/token-actions";
import { API_SCOPES, API_SCOPE_LABELS, MAX_TOKEN_DAYS } from "@/modules/integration/scopes";

/** Issues a token and shows it exactly once. */
export function ApiTokenForm({ owners }: { owners: Array<{ value: string; label: string }> }) {
  const [state, formAction, isPending] = useActionState(createApiTokenAction, initialActionState);

  return (
    <div>
      <FormFeedback state={state} />
      {state.secret ? (
        <Alert
          type="warning"
          showIcon
          message="คัดลอกโทเค็นตอนนี้ ระบบจะไม่แสดงอีก"
          description={
            <Typography.Text code copyable data-testid="api-token-secret">
              {state.secret}
            </Typography.Text>
          }
        />
      ) : null}
      <form
        action={formAction}
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          startTransition(() => formAction(data));
        }}
      >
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
        <fieldset>
          <legend>ขอบเขตการใช้งาน</legend>
          {API_SCOPES.map((scope) => (
            <CheckField
              key={scope}
              name="scopes"
              value={scope}
              label={`${API_SCOPE_LABELS[scope]} (${scope})`}
            />
          ))}
        </fieldset>
        <div>
          <Button type="primary" htmlType="submit" disabled={isPending} aria-busy={isPending}>
            {isPending ? "กำลังดำเนินการ…" : "ออกโทเค็น"}
          </Button>
        </div>
      </form>
    </div>
  );
}
