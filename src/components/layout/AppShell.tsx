"use client";

import { startTransition, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Avatar,
  Badge,
  Button,
  Drawer,
  Dropdown,
  Grid,
  Layout,
  Menu,
  Space,
  Tag,
  Typography,
  type MenuProps,
} from "antd";
import { BellOutlined, LogoutOutlined, MenuOutlined, UserOutlined } from "@ant-design/icons";
import { LinkButton } from "@/components/common/LinkButton";
import { AppBreadcrumb } from "@/components/layout/AppBreadcrumb";
import { AppLogo } from "@/components/layout/AppLogo";
import { RibbonBar } from "@/components/layout/RibbonBar";
import { findNavItem, visibleNavigation } from "@/config/navigation";
import { logoutAction } from "@/modules/identity/actions/auth-actions";
import styles from "./AppShell.module.css";

const { Header, Content, Footer } = Layout;

export interface ShellUser {
  displayName: string;
  username: string | null;
  roleNames: string[];
}

interface AppShellProps {
  orgName: string;
  fiscalYearLabel: string;
  version: string;
  permissions: string[];
  unreadCount: number;
  user: ShellUser;
  children: React.ReactNode;
}

export function AppShell({
  orgName,
  fiscalYearLabel,
  version,
  permissions,
  unreadCount,
  user,
  children,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();
  const screens = Grid.useBreakpoint();

  const groups = useMemo(() => visibleNavigation(permissions), [permissions]);

  // The menu of small screens, where the ribbon does not fit.
  const menuItems = useMemo<MenuProps["items"]>(
    () =>
      groups.map((group) => ({
        key: group.key,
        type: "group",
        label: group.label,
        children: group.items.map((item) => ({
          key: item.key,
          icon: item.icon,
          disabled: !item.enabled,
          label:
            item.enabled && item.href ? (
              <Link href={item.href} onClick={() => setDrawerOpen(false)}>
                {item.label}
              </Link>
            ) : (
              `${item.label} · Phase ${item.phase}`
            ),
        })),
      })),
    [groups],
  );

  const activeKey = findNavItem(pathname)?.key;

  const userMenu: MenuProps["items"] = [
    {
      key: "identity",
      type: "group",
      label: (
        <div className={styles.identity}>
          <Typography.Text strong>{user.displayName}</Typography.Text>
          <Typography.Text type="secondary" className={styles.identitySub}>
            {user.username ? `@${user.username}` : "บัญชี Google"}
          </Typography.Text>
        </div>
      ),
    },
    { type: "divider" },
    {
      key: "profile",
      icon: <UserOutlined />,
      label: <Link href="/profile">ข้อมูลส่วนตัว</Link>,
    },
    {
      key: "logout",
      icon: <LogoutOutlined />,
      label: "ออกจากระบบ",
      onClick: () => startTransition(() => logoutAction()),
    },
  ];

  return (
    <Layout className={styles.root}>
      <div className={styles.top} data-app-top>
        <Header className={styles.header}>
          <div className={styles.headerLeft}>
            <Button
              type="text"
              className={styles.menuButton}
              aria-label="เปิดเมนู"
              icon={<MenuOutlined />}
              onClick={() => setDrawerOpen(true)}
            />
            <Link href="/dashboard" className={styles.brand}>
              <AppLogo tone="onPrimary" />
            </Link>
            <div className={styles.org}>
              <Typography.Text strong ellipsis className={styles.orgName}>
                {orgName}
              </Typography.Text>
              <span className={styles.orgSub}>ระบบบริหารจัดการศูนย์คอมพิวเตอร์</span>
            </div>
          </div>
          <div className={styles.headerRight}>
            <Tag className={styles.fiscalYear}>{fiscalYearLabel}</Tag>
            <Badge count={unreadCount} overflowCount={99} size="small" offset={[-6, 6]}>
              <LinkButton
                type="text"
                shape="circle"
                href="/notifications"
                className={styles.bell}
                icon={<BellOutlined />}
                aria-label={
                  unreadCount > 0 ? `การแจ้งเตือน ยังไม่อ่าน ${unreadCount} รายการ` : "การแจ้งเตือน"
                }
              />
            </Badge>
            <Dropdown menu={{ items: userMenu }} trigger={["click"]} placement="bottomRight">
              <Button type="text" className={styles.userButton}>
                <Space size={8}>
                  <Avatar size="small" icon={<UserOutlined />} />
                  <span className={styles.userText}>
                    <span className={styles.userName}>{user.displayName}</span>
                    <span className={styles.userRole}>
                      {user.roleNames.length > 0 ? user.roleNames.join(" · ") : "ยังไม่ได้รับบทบาท"}
                    </span>
                  </span>
                </Space>
              </Button>
            </Dropdown>
          </div>
        </Header>

        <div className={styles.ribbon}>
          <RibbonBar groups={groups} />
        </div>
      </div>

      <Layout>
        <Content className={styles.content}>
          <div className={styles.breadcrumb}>
            <AppBreadcrumb />
          </div>
          {children}
        </Content>

        <Footer className={styles.footer}>SRU-CCMS v{version} · มหาวิทยาลัยราชภัฏสุราษฎร์ธานี</Footer>
      </Layout>

      <Drawer
        placement="left"
        // Widening the window hides the button that opened it.
        open={drawerOpen && !screens.lg}
        onClose={() => setDrawerOpen(false)}
        size={280}
        closable={false}
        styles={{ body: { padding: 0 } }}
      >
        <div className={styles.drawerLogo}>
          <AppLogo tone="onPrimary" />
        </div>
        <Menu
          mode="inline"
          items={menuItems}
          selectedKeys={activeKey ? [activeKey] : []}
          className={styles.menu}
        />
      </Drawer>
    </Layout>
  );
}
