"use client";

import { Breadcrumb, type BreadcrumbProps } from "antd";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { findNavGroup, getPageLabel } from "@/config/navigation";

export function AppBreadcrumb() {
  const pathname = usePathname();
  const group = findNavGroup(pathname);

  const items: BreadcrumbProps["items"] = [{ title: <Link href="/dashboard">หน้าหลัก</Link> }];

  if (group && group.key !== "overview") {
    items.push({ title: group.label });
  }

  items.push({ title: getPageLabel(pathname) });

  return <Breadcrumb items={items} />;
}
