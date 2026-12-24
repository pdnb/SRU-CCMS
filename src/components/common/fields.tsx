"use client";

/**
 * Labelled Ant Design controls for `ActionForm`. Each posts the text its native
 * counterpart would, so Server Actions and schemas do not depend on the widget:
 * selects and pickers mirror their value into a hidden input.
 */
import type { InputHTMLAttributes, ReactNode } from "react";
import { Checkbox, Form, Input, InputNumber, Radio, Rate, Select, type FormItemProps } from "antd";
import { StarFilled } from "@ant-design/icons";
import type { Option } from "@/components/common/field-utils";
import { isDateKind, ThaiDatePicker } from "@/components/common/ThaiDatePicker";

type Rules = NonNullable<FormItemProps["rules"]>;

interface Common {
  /** Unique on the page: names the value inside the form and links the label. */
  id: string;
  /** Name the value is posted under. */
  name: string;
  label: string;
  hint?: ReactNode;
  required?: boolean;
  disabled?: boolean;
}

function Field({
  id,
  label,
  hint,
  required,
  initialValue,
  rules = [],
  children,
}: Pick<Common, "id" | "label" | "hint" | "required"> & {
  initialValue?: string;
  rules?: Rules;
  children: ReactNode;
}) {
  return (
    <Form.Item
      name={id}
      htmlFor={id}
      label={label}
      extra={hint}
      initialValue={initialValue}
      rules={required ? [{ required: true }, ...rules] : rules}
    >
      {children}
    </Form.Item>
  );
}

const asText = (value: string | number | readonly string[] | null | undefined) =>
  value === null || value === undefined ? undefined : String(value);

/** Out-of-range numbers are explained; `InputNumber` would silently change them. */
function numberRule(min?: number, max?: number, step: number | string = 1): Rules[number] {
  return {
    validator: async (_rule, value: string | number | null | undefined) => {
      if (value === null || value === undefined || value === "") return;
      const number = Number(value);
      if (Number.isNaN(number)) throw new Error("กรุณากรอกตัวเลข");
      if (min !== undefined && number < min) throw new Error(`ต้องไม่น้อยกว่า ${min}`);
      if (max !== undefined && number > max) throw new Error(`ต้องไม่เกิน ${max}`);
      if (step === 1 && !Number.isInteger(number)) throw new Error("กรุณากรอกจำนวนเต็ม");
    },
  };
}

type NativeText = Pick<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "placeholder" | "maxLength" | "inputMode" | "autoComplete" | "readOnly" | "step"
>;

export function TextField({
  id,
  name,
  label,
  hint,
  required,
  disabled,
  defaultValue,
  type,
  min,
  max,
  step,
  ...input
}: Common &
  NativeText & {
    defaultValue?: string | number | null;
    min?: number | string;
    max?: number | string;
  }) {
  const field = { id, label, hint, required, initialValue: asText(defaultValue) };

  if (isDateKind(type)) {
    return (
      <Field {...field}>
        <ThaiDatePicker
          id={id}
          kind={type}
          name={name}
          min={asText(min)}
          max={asText(max)}
          required={required}
          disabled={disabled}
        />
      </Field>
    );
  }

  if (type === "number") {
    const low = min === undefined ? undefined : Number(min);
    const high = max === undefined ? undefined : Number(max);
    return (
      <Field {...field} rules={[numberRule(low, high, step)]}>
        <InputNumber<string>
          id={id}
          name={name}
          stringMode
          step={step}
          disabled={disabled}
          placeholder={input.placeholder}
          readOnly={input.readOnly}
          inputMode={step === undefined ? "numeric" : "decimal"}
          style={{ width: "100%" }}
        />
      </Field>
    );
  }

  if (type === "password") {
    return (
      <Field {...field}>
        <Input.Password id={id} name={name} disabled={disabled} {...input} />
      </Field>
    );
  }

  return (
    <Field {...field} rules={type === "email" ? [{ type: "email" }] : undefined}>
      <Input id={id} name={name} type={type} disabled={disabled} {...input} />
    </Field>
  );
}

export function TextAreaField({
  id,
  name,
  label,
  hint,
  required,
  disabled,
  defaultValue,
  rows = 3,
  maxLength,
  placeholder,
}: Common & {
  defaultValue?: string | null;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
}) {
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      required={required}
      initialValue={asText(defaultValue)}
    >
      <Input.TextArea
        id={id}
        name={name}
        disabled={disabled}
        maxLength={maxLength}
        placeholder={placeholder}
        autoSize={{ minRows: rows, maxRows: Math.max(rows, 12) }}
      />
    </Field>
  );
}

/** Long lists are searchable; short ones stay plain. */
const SEARCHABLE_FROM = 8;

/** Ant Design select that posts like a native one. */
export function SelectControl({
  name,
  value,
  onChange,
  options,
  emptyLabel,
  required,
  disabled,
  ...rest
}: {
  id?: string;
  name?: string;
  value?: string;
  onChange?: (value: string) => void;
  options: Option[];
  emptyLabel?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  // "Choose one" is a prompt when an answer is needed, otherwise a real choice.
  const prompt = required ? emptyLabel : undefined;
  const shown =
    emptyLabel === undefined || required ? options : [{ value: "", label: emptyLabel }, ...options];

  return (
    <>
      <Select<string>
        {...rest}
        value={value === "" && required ? undefined : value}
        onChange={(next) => onChange?.(next)}
        options={shown}
        placeholder={prompt}
        disabled={disabled}
        showSearch={shown.length >= SEARCHABLE_FROM ? { optionFilterProp: "label" } : false}
        style={{ width: "100%" }}
      />
      {name ? <input type="hidden" name={name} value={value ?? ""} disabled={disabled} /> : null}
    </>
  );
}

export function SelectField({
  id,
  name,
  label,
  hint,
  required,
  disabled,
  options,
  emptyLabel,
  defaultValue,
}: Common & { options: Option[]; emptyLabel?: string; defaultValue?: string | null }) {
  // A native select falls back to its first entry; so does this one.
  const first = emptyLabel === undefined ? options[0]?.value : "";
  const known = options.some((option) => option.value === defaultValue);

  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      required={required}
      initialValue={known ? (defaultValue ?? undefined) : first}
    >
      <SelectControl
        id={id}
        name={name}
        options={options}
        emptyLabel={emptyLabel}
        required={required}
        disabled={disabled}
      />
    </Field>
  );
}

export function RadioField({
  id,
  name,
  label,
  hint,
  required,
  disabled,
  options,
  defaultValue,
}: Common & { options: Option[]; defaultValue?: string }) {
  return (
    <Field id={id} label={label} hint={hint} required={required} initialValue={defaultValue}>
      <Radio.Group id={id} name={name} options={options} disabled={disabled} aria-label={label} />
    </Field>
  );
}

function RateControl({
  id,
  name,
  label,
  value = "",
  onChange,
  levels,
}: {
  id: string;
  name: string;
  label: string;
  value?: string;
  onChange?: (value: string) => void;
  levels: string[];
}) {
  return (
    <div role="group" id={id} aria-label={label}>
      <Rate
        value={Number(value)}
        count={levels.length}
        onChange={(stars) => onChange?.(stars ? String(stars) : "")}
        character={({ index = 0 }) => <StarFilled aria-label={`${index + 1} ${levels[index]}`} />}
      />{" "}
      {/* Stars alone do not say which end is good. */}
      <span aria-live="polite">{levels[Number(value) - 1]}</span>
      <input type="hidden" name={name} value={value} />
    </div>
  );
}

/** Star rating; `levels` names each step from the lowest. Posts 1, 2, 3… */
export function RateField({
  id,
  name,
  label,
  hint,
  required,
  levels,
}: Common & { levels: string[] }) {
  return (
    <Field id={id} label={label} hint={hint} required={required}>
      <RateControl id={id} name={name} label={label} levels={levels} />
    </Field>
  );
}

export function CheckField({
  label,
  name,
  value,
  defaultChecked,
  disabled,
}: {
  label: string;
  name: string;
  value?: string;
  defaultChecked?: boolean;
  disabled?: boolean;
}) {
  return (
    <Checkbox name={name} value={value} defaultChecked={defaultChecked} disabled={disabled}>
      {label}
    </Checkbox>
  );
}

/** Related checkboxes under one caption. */
export function CheckGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Form.Item label={label}>
      <div role="group" aria-label={label}>
        {children}
      </div>
    </Form.Item>
  );
}
