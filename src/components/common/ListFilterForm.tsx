import type { InputHTMLAttributes, ReactNode } from "react";
import { Button } from "antd";
import styles from "./list-controls.module.css";

export interface FilterOption {
  value: string;
  label: string;
}

export function FilterSelect({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value: string;
  options: FilterOption[];
}) {
  return (
    <div className={styles.filterField}>
      <label htmlFor={name} className={styles.filterLabel}>
        {label}
      </label>
      <select id={name} name={name} className={styles.filterControl} defaultValue={value}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function FilterInput({
  name,
  label,
  value,
  ...input
}: { name: string; label: string; value: string | undefined } & Pick<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "placeholder"
>) {
  return (
    <div className={styles.filterText}>
      <label htmlFor={name} className={styles.filterLabel}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        className={styles.filterControl}
        defaultValue={value}
        {...input}
      />
    </div>
  );
}

/** GET form around any set of filters, with the submit and reset controls. */
export function FilterBar({
  action,
  submitLabel = "ค้นหา",
  children,
}: {
  action: string;
  submitLabel?: string;
  children: ReactNode;
}) {
  return (
    <form method="get" action={action} className={styles.filterBar}>
      {children}
      <div className={styles.filterActions}>
        <Button type="primary" htmlType="submit">
          {submitLabel}
        </Button>
        {/* A full page load, not <Link>: the uncontrolled inputs must reset too. */}
        <a href={action} className={styles.reset}>
          ล้างตัวกรอง
        </a>
      </div>
    </form>
  );
}

/** Filter bar for list pages with server-side search, filtering and sorting. */
export function ListFilterForm({
  action,
  search,
  searchPlaceholder,
  sort,
  sortOptions,
  order,
  children,
}: {
  action: string;
  search: string | undefined;
  searchPlaceholder?: string;
  sort: string;
  sortOptions: FilterOption[];
  order: "asc" | "desc";
  children?: ReactNode;
}) {
  return (
    <FilterBar action={action}>
      <FilterInput name="q" label="ค้นหา" value={search} placeholder={searchPlaceholder} />
      {children}
      <FilterSelect name="sort" label="เรียงตาม" value={sort} options={sortOptions} />
      <FilterSelect
        name="order"
        label="ลำดับ"
        value={order}
        options={[
          { value: "asc", label: "น้อยไปมาก (ก–ฮ)" },
          { value: "desc", label: "มากไปน้อย (ฮ–ก)" },
        ]}
      />
    </FilterBar>
  );
}
