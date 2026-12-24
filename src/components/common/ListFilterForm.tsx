import { Children, Fragment, isValidElement, type ReactElement, type ReactNode } from "react";
import Link from "next/link";
import { Button, Tag } from "antd";
import type { Option } from "@/components/common/field-utils";
import { CloseOutlined, SearchOutlined } from "@/components/common/icons";
import {
  FilterInput,
  FilterSelect,
  MoreFilters,
  type FilterInputProps,
  type FilterSelectProps,
} from "@/components/common/filter-controls";
import styles from "./list-controls.module.css";

export { FilterInput, FilterSelect };
export type FilterOption = Option;

type FilterElement = ReactElement<FilterSelectProps | FilterInputProps>;

/** Filters next to the search box; the rest are one click away. */
const ALWAYS_SHOWN = 3;

/** Every filter in `children`, looking inside fragments. */
function filtersOf(children: ReactNode): FilterElement[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return [];
    return child.type === Fragment
      ? filtersOf(child.props.children)
      : [child as unknown as FilterElement];
  });
}

/** What a filter is set to, unless that is its resting state. */
function activeChoice({ props }: FilterElement): string | null {
  if (!("options" in props)) return props.value || null;
  const chosen = props.options.find((option) => option.value === props.value);
  return !chosen || chosen === props.options[0] ? null : chosen.label;
}

/** GET form around any set of filters, with the submit and reset controls. */
export function FilterBar({
  action,
  submitLabel = "ค้นหา",
  extra,
  children,
}: {
  action: string;
  submitLabel?: string;
  /** Controls that belong behind "more filters" whatever their number. */
  extra?: ReactNode;
  children: ReactNode;
}) {
  const filters = filtersOf(children);
  const hasSearch = filters.some((filter) => filter.props.name === "q");
  const shown = filters.slice(0, ALWAYS_SHOWN + (hasSearch ? 1 : 0));
  const hidden = filters.slice(shown.length);
  // The fields keep their own state, so new values from the URL need new fields.
  const state = filters.map(({ props }) => `${props.name}=${props.value ?? ""}`).join("&");

  return (
    <form key={state} method="get" action={action} className={styles.filterBar}>
      {shown}
      <div className={styles.filterActions}>
        <Button type="primary" htmlType="submit" icon={<SearchOutlined aria-hidden />}>
          {submitLabel}
        </Button>
        {/* A full page load, not <Link>: the uncontrolled inputs must reset too. */}
        <a href={action} className={styles.reset}>
          ล้างตัวกรอง
        </a>
      </div>
      {hidden.length > 0 || extra ? (
        <MoreFilters defaultOpen={hidden.some((filter) => activeChoice(filter) !== null)}>
          {hidden}
          {extra}
        </MoreFilters>
      ) : null}
    </form>
  );
}

/** The filters in use, each removable on its own. */
function ActiveFilters({ action, filters }: { action: string; filters: FilterElement[] }) {
  const current = new URLSearchParams();
  for (const { props } of filters) {
    if (props.value) current.set(props.name, props.value);
  }
  const active = filters.flatMap((filter) => {
    const choice = activeChoice(filter);
    if (choice === null) return [];
    const { props } = filter;
    const params = new URLSearchParams(current);
    const resting = "options" in props ? props.options[0]?.value : "";
    if (resting) params.set(props.name, resting);
    else params.delete(props.name);
    return [{ name: props.name, label: props.label, choice, href: `${action}?${params}` }];
  });
  if (active.length === 0) return null;

  return (
    <div className={styles.active} role="group" aria-label="ตัวกรองที่ใช้อยู่">
      {active.map((filter) => (
        <Tag key={filter.name} color="blue">
          {filter.label}: {filter.choice}{" "}
          <Link href={filter.href} aria-label={`เอาตัวกรอง ${filter.label} ออก`}>
            <CloseOutlined aria-hidden />
          </Link>
        </Tag>
      ))}
    </div>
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
  const query = (
    <FilterInput key="q" name="q" label="ค้นหา" value={search} placeholder={searchPlaceholder} />
  );
  const sorting = [
    <FilterSelect key="sort" name="sort" label="เรียงตาม" value={sort} options={sortOptions} />,
    <FilterSelect
      key="order"
      name="order"
      label="ลำดับ"
      value={order}
      options={[
        { value: "asc", label: "น้อยไปมาก (ก–ฮ)" },
        { value: "desc", label: "มากไปน้อย (ฮ–ก)" },
      ]}
    />,
  ];

  return (
    <>
      <FilterBar key={`${sort}:${order}`} action={action} extra={sorting}>
        {query}
        {children}
      </FilterBar>
      <ActiveFilters action={action} filters={filtersOf([query, children])} />
    </>
  );
}
