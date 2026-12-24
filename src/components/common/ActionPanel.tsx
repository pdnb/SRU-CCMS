"use client";

import { useRef, useState, type ReactNode } from "react";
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
  const inside = useRef<HTMLDivElement>(null);
  const content = (
    <ActionDoneContext value={onClose}>
      <div ref={inside}>{children}</div>
    </ActionDoneContext>
  );

  const afterOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      afterClose?.();
      return;
    }
    // A drawer focuses the layer around the dialog, so its title would not be read out.
    const dialog = inside.current?.closest<HTMLElement>('[role="dialog"]');
    if (!dialog || dialog.contains(document.activeElement)) return;
    dialog.tabIndex = -1;
    dialog.style.outline = "none";
    dialog.focus({ preventScroll: true });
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

/** Names the button after its panel; the visible words stay whole, as speech control needs. */
const accessibleName = (label: string, title: string) =>
  title.startsWith(label) ? `${label} ${title.slice(label.length).trim()}` : `${label}: ${title}`;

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
        aria-label={title === label ? undefined : accessibleName(label, title)}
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
