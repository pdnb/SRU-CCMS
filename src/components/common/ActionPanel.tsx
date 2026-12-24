"use client";

import { useState, type ReactNode } from "react";
import { Button, Drawer, Modal, type ButtonProps } from "antd";
import { ActionDoneContext } from "@/components/common/action-context";

/** One or two fields fit a dialog; anything longer gets a drawer. */
export type PanelKind = "dialog" | "drawer";

/** Holds a form over the page and closes itself once the form succeeds. */
export function PanelSurface({
  open,
  title,
  kind,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  kind: PanelKind;
  onClose: () => void;
  children: ReactNode;
}) {
  const content = <ActionDoneContext value={onClose}>{children}</ActionDoneContext>;

  // Contents are dropped on closing, so a reopened form starts from the record.
  return kind === "dialog" ? (
    <Modal open={open} title={title} onCancel={onClose} footer={null} destroyOnHidden>
      {content}
    </Modal>
  ) : (
    <Drawer open={open} title={title} onClose={onClose} size="min(600px, 100vw)" destroyOnHidden>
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
      <Button {...button} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <PanelSurface open={open} title={title} kind={kind} onClose={() => setOpen(false)}>
        {children}
      </PanelSurface>
    </>
  );
}
