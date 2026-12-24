"use client";

import { DatePicker } from "antd";
import dayjs from "dayjs";
import { buddhistEra } from "@/components/common/buddhist-era";

const BuddhistDatePicker = DatePicker.generatePicker(buddhistEra);

/** `stored` is what native date inputs submit, which the server schemas expect. */
const KINDS = {
  date: { shown: "DD/MM/YYYY", stored: "YYYY-MM-DD" },
  month: { shown: "MMMM YYYY", stored: "YYYY-MM" },
  "datetime-local": { shown: "DD/MM/YYYY HH:mm", stored: "YYYY-MM-DDTHH:mm" },
} as const;

export type DateKind = keyof typeof KINDS;

export const isDateKind = (type: string | undefined): type is DateKind =>
  type !== undefined && type in KINDS;

const toDay = (value: string | undefined) => (value ? dayjs(value) : undefined);

/** Date input showing Buddhist-era years; posts the same text as a native one. */
export function ThaiDatePicker({
  kind = "date",
  name,
  value,
  onChange,
  min,
  max,
  required,
  disabled,
  ...aria
}: {
  id?: string;
  kind?: DateKind;
  name?: string;
  value?: string;
  onChange?: (value: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  const { shown, stored } = KINDS[kind];

  return (
    <div
      style={{ display: "contents" }}
      // Enter confirms the typed date; it must not also send a half-filled form.
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
          event.preventDefault();
        }
      }}
    >
      <BuddhistDatePicker
        {...aria}
        picker={kind === "month" ? "month" : "date"}
        showTime={kind === "datetime-local" ? { format: "HH:mm" } : false}
        format={shown}
        placeholder={kind === "month" ? "เลือกเดือน" : "วว/ดด/ปปปป (พ.ศ.)"}
        value={toDay(value) ?? null}
        minDate={toDay(min)}
        maxDate={toDay(max)}
        allowClear={!required}
        disabled={disabled}
        onChange={(date) => onChange?.(date ? date.format(stored) : "")}
        style={{ width: "100%" }}
      />
      {name ? <input type="hidden" name={name} value={value ?? ""} disabled={disabled} /> : null}
    </div>
  );
}
