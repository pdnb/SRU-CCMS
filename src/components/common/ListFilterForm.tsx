import type { ReactNode } from "react";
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
      <select id={name} name={name} className={styles.select} defaultValue={value}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** GET form for server-side search, filtering and sorting of list pages. */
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
  searchPlaceholder: string;
  sort: string;
  sortOptions: FilterOption[];
  order: "asc" | "desc";
  children?: ReactNode;
}) {
  return (
    <form method="get" action={action} className={styles.filterBar}>
      <div className={styles.filterField}>
        <label htmlFor="q" className={styles.filterLabel}>
          ค้นหา
        </label>
        <input
          id="q"
          name="q"
          className={styles.filterInput}
          defaultValue={search}
          placeholder={searchPlaceholder}
        />
      </div>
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
      <Button type="primary" htmlType="submit">
        ค้นหา
      </Button>
    </form>
  );
}
