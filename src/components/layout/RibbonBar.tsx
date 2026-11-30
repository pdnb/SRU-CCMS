"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Tooltip } from "antd";
import { DownOutlined, UpOutlined } from "@ant-design/icons";
import {
  findNavGroup,
  findNavItem,
  ribbonSections,
  type NavGroup,
  type NavItem,
} from "@/config/navigation";
import styles from "./RibbonBar.module.css";

const STORAGE_KEY = "ccms.ribbon.collapsed";
const CHANGE_EVENT = "ccms:ribbon";

/** Kept in memory too, so the ribbon still collapses when storage is blocked. */
let memoryCollapsed = false;

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function readCollapsed() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return memoryCollapsed;
  }
}

function writeCollapsed(value: boolean) {
  memoryCollapsed = value;
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  } catch {
    // Storage is blocked: the choice lasts until the page is reloaded.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function tabTarget(key: string, index: number, count: number): number | null {
  switch (key) {
    case "ArrowLeft":
      return (index - 1 + count) % count;
    case "ArrowRight":
      return (index + 1) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

interface RibbonButtonProps {
  item: NavItem;
  active: boolean;
  onNavigate: () => void;
}

function RibbonButton({ item, active, onNavigate }: RibbonButtonProps) {
  const content = (
    <>
      <span className={styles.icon} aria-hidden="true">
        {item.icon}
      </span>
      <span className={styles.label}>{item.label}</span>
    </>
  );

  if (!item.enabled || !item.href) {
    return (
      <Tooltip title={`Phase ${item.phase}`}>
        <span className={`${styles.button} ${styles.disabled}`} aria-disabled="true">
          {content}
        </span>
      </Tooltip>
    );
  }

  return (
    <Link
      href={item.href}
      className={styles.button}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
    >
      {content}
    </Link>
  );
}

/**
 * Office-style main menu: one tab per menu group and one large button per page.
 * `groups` must already be filtered by permission. Tabs only switch the panel;
 * the buttons navigate.
 */
export function RibbonBar({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  const id = useId();
  const rootRef = useRef<HTMLElement>(null);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);

  const pageGroupKey = findNavGroup(pathname)?.key;
  const activeItemKey = findNavItem(pathname)?.key;

  // What the user picked since arriving on this page; navigating discards it.
  const [view, setView] = useState({ pathname, tab: pageGroupKey, peek: false });
  if (view.pathname !== pathname) {
    setView({ pathname, tab: pageGroupKey, peek: false });
  }

  const selected = groups.find((group) => group.key === view.tab) ?? groups[0];
  const selectedKey = selected?.key;
  const peeking = collapsed && view.peek;
  const panelOpen = !collapsed || peeking;

  const closePeek = () => setView((current) => ({ ...current, peek: false }));
  const selectTab = (tab: string) => setView((current) => ({ ...current, tab, peek: true }));

  const toggleCollapsed = () => {
    closePeek();
    writeCollapsed(!collapsed);
  };

  useEffect(() => {
    if (!peeking) return;

    const close = () => setView((current) => ({ ...current, peek: false }));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Focus inside the vanishing panel would otherwise drop to the page.
      if (selectedKey && rootRef.current?.contains(document.activeElement)) {
        tabRefs.current.get(selectedKey)?.focus();
      }
      close();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [peeking, selectedKey]);

  if (!selected) return null;

  const panelId = `${id}-panel`;
  const tabId = (key: string) => `${id}-tab-${key}`;

  return (
    <nav ref={rootRef} className={styles.ribbon} aria-label="เมนูหลัก">
      <div className={styles.strip}>
        <div className={styles.tabs} role="tablist" aria-label="หมวดเมนู">
          {groups.map((group, index) => {
            const isSelected = group.key === selected.key;

            return (
              <button
                key={group.key}
                ref={(node) => {
                  if (node) tabRefs.current.set(group.key, node);
                  else tabRefs.current.delete(group.key);
                }}
                type="button"
                role="tab"
                id={tabId(group.key)}
                className={panelOpen ? styles.tab : `${styles.tab} ${styles.tabClosed}`}
                aria-selected={isSelected}
                aria-controls={isSelected ? panelId : undefined}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => selectTab(group.key)}
                onDoubleClick={toggleCollapsed}
                onKeyDown={(event) => {
                  const target = tabTarget(event.key, index, groups.length);
                  const next = target === null ? undefined : groups[target];
                  if (!next) return;
                  event.preventDefault();
                  selectTab(next.key);
                  tabRefs.current.get(next.key)?.focus();
                }}
              >
                {group.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "แสดงริบบอน" : "ย่อริบบอน"}
          title={collapsed ? "แสดงริบบอน" : "ย่อริบบอน"}
          onClick={toggleCollapsed}
        >
          {collapsed ? <DownOutlined /> : <UpOutlined />}
        </button>
      </div>

      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={tabId(selected.key)}
        className={peeking ? `${styles.panel} ${styles.overlay}` : styles.panel}
        hidden={!panelOpen}
      >
        {panelOpen
          ? ribbonSections(selected).map((section, index) => {
              const captionId = `${id}-section-${index}`;

              return (
                <div
                  key={section.label}
                  className={styles.section}
                  role="group"
                  aria-labelledby={captionId}
                >
                  <ul className={styles.buttons}>
                    {section.items.map((item) => (
                      <li key={item.key}>
                        <RibbonButton
                          item={item}
                          active={item.key === activeItemKey}
                          onNavigate={closePeek}
                        />
                      </li>
                    ))}
                  </ul>
                  <span id={captionId} className={styles.caption}>
                    {section.label}
                  </span>
                </div>
              );
            })
          : null}
      </div>
    </nav>
  );
}
