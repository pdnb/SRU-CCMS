/** Labelled native form controls. No hooks, so server and client can use them. */
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import type { TextareaHTMLAttributes } from "react";
import styles from "./records.module.css";

export interface Option {
  value: string;
  label: string;
}

/** Label, required mark and hint around any control. */
export function Field({
  id,
  label,
  required,
  hint,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {required ? (
          <span aria-hidden="true" className={styles.required}>
            {" *"}
          </span>
        ) : null}
      </label>
      {children}
      {hint ? <span className={styles.hint}>{hint}</span> : null}
    </div>
  );
}

type Common = { id: string; label: string; hint?: string };

export function TextField({
  id,
  label,
  hint,
  ...input
}: Common & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field id={id} label={label} hint={hint} required={input.required}>
      <input id={id} className={styles.control} {...input} />
    </Field>
  );
}

export function TextAreaField({
  id,
  label,
  hint,
  ...input
}: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Field id={id} label={label} hint={hint} required={input.required}>
      <textarea id={id} className={styles.textarea} {...input} />
    </Field>
  );
}

export function SelectField({
  id,
  label,
  hint,
  options,
  emptyLabel,
  ...select
}: Common & { options: Option[]; emptyLabel?: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field id={id} label={label} hint={hint} required={select.required}>
      <select id={id} className={styles.control} {...select}>
        {emptyLabel !== undefined ? <option value="">{emptyLabel}</option> : null}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function CheckField({
  label,
  ...input
}: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={styles.check}>
      <input type="checkbox" {...input} />
      {label}
    </label>
  );
}

export const toDateInput = (value: Date | null | undefined): string =>
  value ? value.toISOString().slice(0, 10) : "";

export const toOptions = <T extends string>(labels: Readonly<Record<T, string>>): Option[] =>
  (Object.entries(labels) as Array<[T, string]>).map(([value, label]) => ({ value, label }));

/** Keeps a record's current choice selectable even if it is no longer offered. */
export function withCurrent(options: Option[], current: Option | null | undefined): Option[] {
  if (!current || options.some((option) => option.value === current.value)) return options;
  return [current, ...options];
}
