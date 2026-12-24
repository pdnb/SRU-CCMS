"use client";

import { useState, type ReactNode } from "react";
import { Button, Drawer, Modal, type ButtonProps } from "antd";
import { ActionDoneContext } from "@/components/common/action-context";

/** One or two fields fit a dialog; anything longer gets a drawer. */
export type PanelKind = "dialog" | "drawer";

/** Ant Design names the close button in English. */
const CLOSABLE = { "aria-label": "ปิด" };

/** Holds a form over the page and closes itself once the form succeeds. */
export function PanelSurface({
  open,
  title,
  kind,
  onClose,
  afterClose,
  children,
}: {
  open: boolean;
  title: string;
  kind: PanelKind;
  onClose: () => void;
  /** For returning focus when what opened the panel is gone, such as a menu item. */
  afterClose?: () => void;
  children: ReactNode;
}) {
  const content = <ActionDoneContext value={onClose}>{children}</ActionDoneContext>;

  const afterOpenChange = (isOpen: boolean) => {
    if (!isOpen) afterClose?.();
  };

  // Contents are dropped on closing, so a reopened form starts from the record.
  return kind === "dialog" ? (
    <Modal
      afterOpenChange={afterOpenChange}
      open={open}
      title={title}
      onCancel={onClose}
      footer={null}
      closable={CLOSABLE}
      destroyOnHidden
    >
      {content}
    </Modal>
  ) : (
    <Drawer
      afterOpenChange={afterOpenChange}
      open={open}
      title={title}
      onClose={onClose}
      size="min(600px, 100vw)"
      closable={CLOSABLE}
      destroyOnHidden
    >
      {content}
    </Drawer>
  );
}

/** Button that opens a form in a drawer or dialog. */
export function ActionPanel({
  label,
  title = label,
  kind = "drawer",
  children,
  ...button
}: Pick<ButtonProps, "type" | "size" | "danger" | "icon"> & {
  label: string;
  title?: string;
  kind?: PanelKind;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        {...button}
        aria-label={title === label ? undefined : title}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <PanelSurface open={open} title={title} kind={kind} onClose={() => setOpen(false)}>
        {children}
      </PanelSurface>
    </>
  );
}
