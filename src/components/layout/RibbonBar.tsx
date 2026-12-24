"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { usePathname } from "next/navigation";
import { Button, ConfigProvider, Tabs, Tooltip, type ThemeConfig } from "antd";
import { DownOutlined, UpOutlined } from "@ant-design/icons";
import { LinkButton } from "@/components/common/LinkButton";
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

/** The strip sits on the brand blue. White on it is 6.4:1; see ADR-0010. */
const STRIP_THEME: ThemeConfig = {
  components: {
    Tabs: {
      cardBg: "transparent",
      cardPadding: "6px 14px",
      cardGutter: 2,
      horizontalMargin: "0",
      colorBorderSecondary: "transparent",
      itemColor: "#ffffff",
      itemHoverColor: "#ffffff",
      // The selected tab joins the panel below it.
      itemActiveColor: "#0958d9",
      itemSelectedColor: "#0958d9",
      colorBgContainer: "#f8fafc",
    },
  },
};

function RibbonButton({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate: () => void;
}) {
  const label = <span className={styles.label}>{item.label}</span>;
  const icon = <span aria-hidden="true">{item.icon}</span>;

  if (!item.enabled || !item.href) {
    return (
      <Tooltip title={`Phase ${item.phase}`}>
        <Button type="text" disabled className={styles.button} icon={icon}>
          {label}
        </Button>
      </Tooltip>
    );
  }

  return (
    <LinkButton
      type="text"
      href={item.href}
      className={styles.button}
      icon={icon}
      aria-current={active ? "page" : undefined}
      onNavigate={onNavigate}
    >
      {label}
    </LinkButton>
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

  const tabElement = (key: string) => document.getElementById(`${id}-tab-${key}`);

  // Arrows select as they move, which Ant Design leaves to a second key press.
  const onTabKeyDown = (event: ReactKeyboardEvent) => {
    const index = groups.findIndex((group) => event.target === tabElement(group.key));
    const target = index < 0 ? null : tabTarget(event.key, index, groups.length);
    const next = target === null ? undefined : groups[target];
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    selectTab(next.key);
    tabElement(next.key)?.focus();
  };

  useEffect(() => {
    if (!peeking) return;

    const close = () => setView((current) => ({ ...current, peek: false }));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Focus inside the vanishing panel would otherwise drop to the page.
      if (selectedKey && rootRef.current?.contains(document.activeElement)) {
        document.getElementById(`${id}-tab-${selectedKey}`)?.focus();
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
  }, [id, peeking, selectedKey]);

  if (!selected) return null;

  const toggleLabel = collapsed ? "แสดงริบบอน" : "ย่อริบบอน";
  const panel = ribbonSections(selected).map((section, index) => {
    const captionId = `${id}-section-${index}`;

    return (
      <div key={section.label} className={styles.section} role="group" aria-labelledby={captionId}>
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
  });

  return (
    <nav
      ref={rootRef}
      className={styles.ribbon}
      aria-label="เมนูหลัก"
      onKeyDownCapture={onTabKeyDown}
      onDoubleClick={(event) => {
        if ((event.target as Element).closest('[role="tab"]')) toggleCollapsed();
      }}
    >
      <ConfigProvider theme={STRIP_THEME}>
        <Tabs
          id={id}
          type="card"
          animated={false}
          destroyOnHidden
          activeKey={selected.key}
          onTabClick={selectTab}
          classNames={{
            header: panelOpen ? styles.strip : `${styles.strip} ${styles.closed}`,
            body: `${styles.body} ${peeking ? styles.overlay : ""}`,
          }}
          styles={{ body: { display: panelOpen ? undefined : "none" } }}
          items={groups.map((group) => ({
            key: group.key,
            label: group.label,
            children:
              panelOpen && group.key === selected.key ? (
                <div className={styles.panel}>{panel}</div>
              ) : null,
          }))}
        />
      </ConfigProvider>
      {/* Not `tabBarExtraContent`: that puts a button inside the tab list. */}
      <Tooltip title={toggleLabel}>
        <Button
          type="text"
          size="small"
          className={styles.toggle}
          aria-expanded={!collapsed}
          aria-label={toggleLabel}
          icon={collapsed ? <DownOutlined /> : <UpOutlined />}
          onClick={toggleCollapsed}
        />
      </Tooltip>
    </nav>
  );
}
