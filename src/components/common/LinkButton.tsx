"use client";

import type { MouseEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, type ButtonProps } from "antd";
import { ArrowLeftOutlined } from "@ant-design/icons";

/** True for clicks the browser should handle itself, such as "open in new tab". */
export const isModifiedClick = (event: MouseEvent) =>
  event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;

/** A link that looks like a button: one element, not a button inside a link. */
export function LinkButton({
  href,
  back = false,
  icon,
  onNavigate,
  children,
  ...button
}: Pick<
  ButtonProps,
  "type" | "size" | "shape" | "danger" | "className" | "aria-label" | "aria-current"
> & {
  href: string;
  /** Leads back to the list this record came from. */
  back?: boolean;
  icon?: ReactNode;
  onNavigate?: () => void;
  children?: ReactNode;
}) {
  const router = useRouter();
  const prefetch = () => router.prefetch(href);

  return (
    <Button
      {...button}
      href={href}
      icon={icon ?? (back ? <ArrowLeftOutlined aria-hidden /> : undefined)}
      onMouseEnter={prefetch}
      onFocus={prefetch}
      onClick={(event) => {
        if (isModifiedClick(event)) return;
        event.preventDefault();
        onNavigate?.();
        router.push(href);
      }}
    >
      {children}
    </Button>
  );
}
