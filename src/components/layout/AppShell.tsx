"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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
import {
  BellOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { AppBreadcrumb } from "@/components/layout/AppBreadcrumb";
import { AppLogo } from "@/components/layout/AppLogo";
import { visibleNavigation } from "@/config/navigation";
import { logoutAction } from "@/modules/identity/actions/auth-actions";
import styles from "./AppShell.module.css";

const { Header, Sider, Content, Footer } = Layout;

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
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.lg;

  const groups = useMemo(() => visibleNavigation(permissions), [permissions]);

  const menuItems = useMemo<MenuProps["items"]>(
    () =>
      groups.map((group) => ({
        key: group.key,
        type: "group",
        label: group.label,
        children: group.items.map((item) => {
          const href = item.href;

          return {
            key: item.key,
            icon: item.icon,
            label: item.enabled ? item.label : `${item.label} · Phase ${item.phase}`,
            disabled: !item.enabled,
            onClick:
              item.enabled && href
                ? () => {
                    setDrawerOpen(false);
                    router.push(href);
                  }
                : undefined,
          };
        }),
      })),
    [groups, router],
  );

  const selectedKeys = useMemo(() => {
    const active = groups
      .flatMap((group) => group.items)
      .filter((item) => item.enabled && item.href)
      .sort((a, b) => (b.href?.length ?? 0) - (a.href?.length ?? 0))
      .find((item) => item.href === pathname || pathname.startsWith(`${item.href}/`));

    return active ? [active.key] : [];
  }, [groups, pathname]);

  const menu = (
    <Menu
      theme="dark"
      mode="inline"
      items={menuItems}
      selectedKeys={selectedKeys}
      className={styles.menu}
    />
  );

  const userMenu: MenuProps["items"] = [
    {
      key: "identity",
      disabled: true,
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
      label: (
        <form action={logoutAction}>
          <button type="submit" className={styles.logoutButton}>
            ออกจากระบบ
          </button>
        </form>
      ),
    },
  ];

  return (
    <Layout className={styles.root}>
      {isMobile ? null : (
        <Sider width={260} collapsedWidth={80} collapsed={collapsed} trigger={null} theme="dark">
          <div className={styles.logoWrap}>
            <Link
              href="/dashboard"
              // Expanded, the visible name labels the link; collapsed, there is none.
              aria-label={collapsed ? "กลับไปหน้าแดชบอร์ด" : undefined}
            >
              <AppLogo collapsed={collapsed} />
            </Link>
          </div>
          {menu}
        </Sider>
      )}

      <Layout>
        <Header className={styles.header}>
          <div className={styles.headerLeft}>
            <Button
              type="text"
              aria-label={isMobile || collapsed ? "เปิดเมนู" : "ย่อเมนู"}
              icon={isMobile || collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => {
                if (isMobile) {
                  setDrawerOpen(true);
                } else {
                  setCollapsed((value) => !value);
                }
              }}
            />
            <div className={styles.org}>
              <Typography.Text strong ellipsis>
                {orgName}
              </Typography.Text>
              <span className={styles.orgSub}>ระบบบริหารจัดการศูนย์คอมพิวเตอร์</span>
            </div>
          </div>
          <div className={styles.headerRight}>
            <Tag color="blue" className={styles.fiscalYear}>
              {fiscalYearLabel}
            </Tag>
            <Link
              href="/notifications"
              className={styles.bell}
              aria-label={
                unreadCount > 0 ? `การแจ้งเตือน ยังไม่อ่าน ${unreadCount} รายการ` : "การแจ้งเตือน"
              }
            >
              <Badge count={unreadCount} overflowCount={99} size="small">
                <BellOutlined className={styles.bellIcon} />
              </Badge>
            </Link>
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
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={280}
        closable={false}
        styles={{ body: { padding: 0, background: "#001529" } }}
      >
        <AppLogo />
        {menu}
      </Drawer>
    </Layout>
  );
}
