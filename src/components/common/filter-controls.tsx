"use client";

import { useId, useState, type ReactNode } from "react";
import { Button, Input } from "antd";
import { FilterOutlined } from "@ant-design/icons";
import type { Option } from "@/components/common/field-utils";
import { SelectControl } from "@/components/common/fields";
import { isDateKind, ThaiDatePicker } from "@/components/common/ThaiDatePicker";
import styles from "./list-controls.module.css";

export interface FilterSelectProps {
  name: string;
  label: string;
  value: string;
  options: Option[];
}

export function FilterSelect({ name, label, value, options }: FilterSelectProps) {
  const [chosen, setChosen] = useState(value);

  return (
    <div className={styles.filterField}>
      <label htmlFor={name} className={styles.filterLabel}>
        {label}
      </label>
      <SelectControl id={name} name={name} value={chosen} onChange={setChosen} options={options} />
    </div>
  );
}

export interface FilterInputProps {
  name: string;
  label: string;
  value: string | undefined;
  type?: string;
  placeholder?: string;
}

export function FilterInput({ name, label, value, type, placeholder }: FilterInputProps) {
  const [text, setText] = useState(value ?? "");

  return (
    <div className={isDateKind(type) ? styles.filterField : styles.filterText}>
      <label htmlFor={name} className={styles.filterLabel}>
        {label}
      </label>
      {isDateKind(type) ? (
        <ThaiDatePicker id={name} name={name} kind={type} value={text} onChange={setText} />
      ) : (
        <Input
          id={name}
          name={name}
          type={type}
          defaultValue={value}
          placeholder={placeholder}
          allowClear
        />
      )}
    </div>
  );
}

/** Stays in the form while hidden, so its values are submitted either way. */
export function MoreFilters({
  defaultOpen,
  children,
}: {
  defaultOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();

  return (
    <>
      <Button
        icon={<FilterOutlined aria-hidden />}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        ตัวกรองเพิ่มเติม
      </Button>
      <div id={id} className={styles.more} hidden={!open}>
        {children}
      </div>
    </>
  );
}
