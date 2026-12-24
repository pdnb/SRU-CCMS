"use client";

import { useRef, useState, type ReactNode } from "react";
import { Button, Dropdown, type MenuProps } from "antd";
import { DownOutlined } from "@ant-design/icons";
import { PanelSurface, type PanelKind } from "@/components/common/ActionPanel";

export interface MenuAction {
  key: string;
  label: string;
  danger?: boolean;
  kind?: PanelKind;
  content: ReactNode;
}

/** The less frequent actions of a record; each opens its form over the page. */
export function ActionMenu({
  actions,
  label = "ดำเนินการ",
}: {
  actions: MenuAction[];
  label?: string;
}) {
  // The action stays set while its panel is closing.
  const [current, setCurrent] = useState<MenuAction | null>(null);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (actions.length === 0) return null;

  const toItem = ({ key, label: text, danger }: MenuAction) => ({ key, label: text, danger });
  const safe = actions.filter((action) => !action.danger).map(toItem);
  const risky = actions.filter((action) => action.danger).map(toItem);
  const items: MenuProps["items"] =
    safe.length > 0 && risky.length > 0
      ? [...safe, { type: "divider" }, ...risky]
      : [...safe, ...risky];
  // Fresh content after a server refresh, when the action is still offered.
  const shown = actions.find((action) => action.key === current?.key) ?? current;

  return (
    <>
      <Dropdown
        trigger={["click"]}
        placement="bottomRight"
        menu={{
          items,
          onClick: ({ key }) => {
            setCurrent(actions.find((action) => action.key === key) ?? null);
            setOpen(true);
          },
        }}
      >
        <Button
          ref={trigger}
          icon={<DownOutlined aria-hidden />}
          iconPlacement="end"
          aria-haspopup="menu"
        >
          {label}
        </Button>
      </Dropdown>
      {shown ? (
        <PanelSurface
          key={shown.key}
          open={open}
          title={shown.label}
          kind={shown.kind ?? "drawer"}
          onClose={() => setOpen(false)}
          afterClose={() => trigger.current?.focus()}
        >
          {shown.content}
        </PanelSurface>
      ) : null}
    </>
  );
}
