import type { ReactNode } from "react";
import {
  AccountBookOutlined,
  BarChartOutlined,
  ControlOutlined,
  FileDoneOutlined,
  PieChartOutlined,
  SolutionOutlined,
  TagsOutlined,
  ApartmentOutlined,
  AppstoreOutlined,
  ApiOutlined,
  AuditOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  FileExcelOutlined,
  SyncOutlined,
  CheckSquareOutlined,
  FundOutlined,
  ScheduleOutlined,
  CloudServerOutlined,
  ContainerOutlined,
  DashboardOutlined,
  ExperimentOutlined,
  HistoryOutlined,
  IdcardOutlined,
  LaptopOutlined,
  LineChartOutlined,
  ProjectOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  TeamOutlined,
  ToolOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { hasAnyPermission, type PermissionCode } from "@/modules/identity/permissions";

export type NavPhase = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface NavItem {
  key: string;
  label: string;
  icon?: ReactNode;
  href?: string;
  /** Caption of the ribbon group holding the button; items of one section are adjacent. */
  section?: string;
  phase: NavPhase;
  enabled: boolean;
  /** Permission required to see the route; with several, any one is enough. */
  permission?: PermissionCode | readonly PermissionCode[];
}

export interface NavGroup {
  key: string;
  label: string;
  items: NavItem[];
}

/**
 * Information architecture for the full system. Phase 1/2 routes are enabled;
 * planned modules are shown disabled with their delivery phase.
 *
 * Navigation visibility is UX only — never an authorization control. Every
 * page, Server Action and Route Handler re-checks permissions on the server.
 */
export const navigation: NavGroup[] = [
  {
    key: "overview",
    label: "ภาพรวม",
    items: [
      {
        key: "dashboard",
        label: "แดชบอร์ด",
        icon: <DashboardOutlined />,
        href: "/dashboard",
        section: "ภาพรวม",
        phase: 1,
        enabled: true,
        permission: "dashboard.view",
      },
      {
        key: "health",
        label: "สถานะระบบ",
        icon: <SafetyCertificateOutlined />,
        href: "/system/health",
        section: "ภาพรวม",
        phase: 1,
        enabled: true,
        permission: "system.health.read",
      },
    ],
  },
  {
    key: "organization",
    label: "องค์กรและบุคลากร",
    items: [
      {
        key: "departments",
        label: "หน่วยงาน",
        icon: <ApartmentOutlined />,
        href: "/organization/departments",
        section: "โครงสร้าง",
        phase: 3,
        enabled: true,
        permission: "organization.departments.read",
      },
      {
        key: "positions",
        label: "ตำแหน่ง",
        icon: <IdcardOutlined />,
        href: "/organization/positions",
        section: "โครงสร้าง",
        phase: 3,
        enabled: true,
        permission: "organization.positions.read",
      },
      {
        key: "teams",
        label: "ทีมงาน",
        icon: <TeamOutlined />,
        href: "/organization/teams",
        section: "โครงสร้าง",
        phase: 3,
        enabled: true,
        permission: "organization.teams.read",
      },
      {
        key: "personnel",
        label: "บุคลากร",
        icon: <UserOutlined />,
        href: "/organization/personnel",
        section: "บุคลากร",
        phase: 3,
        enabled: true,
        permission: "organization.personnel.read",
      },
    ],
  },
  {
    key: "work",
    label: "การบริหารงาน",
    items: [
      {
        key: "work-dashboard",
        label: "แดชบอร์ดงาน",
        icon: <FundOutlined />,
        href: "/work/dashboard",
        section: "ติดตามงาน",
        phase: 4,
        enabled: true,
        permission: "work.tasks.read",
      },
      {
        key: "tasks",
        label: "งานและภารกิจ",
        icon: <ContainerOutlined />,
        href: "/work/tasks",
        section: "ติดตามงาน",
        phase: 4,
        enabled: true,
        permission: "work.tasks.read",
      },
      {
        key: "work-plans",
        label: "แผนงาน",
        icon: <ScheduleOutlined />,
        href: "/work/plans",
        section: "แผนและโครงการ",
        phase: 4,
        enabled: true,
        permission: "work.plans.read",
      },
      {
        key: "projects",
        label: "โครงการ",
        icon: <ProjectOutlined />,
        href: "/work/projects",
        section: "แผนและโครงการ",
        phase: 4,
        enabled: true,
        permission: "work.projects.read",
      },
      {
        key: "approval-workflows",
        label: "ขั้นตอนอนุมัติ",
        icon: <CheckSquareOutlined />,
        href: "/work/approval-workflows",
        section: "ตั้งค่า",
        phase: 4,
        enabled: true,
        permission: "work.workflows.manage",
      },
    ],
  },
  {
    key: "service",
    label: "บริการไอที",
    items: [
      {
        key: "helpdesk",
        label: "แจ้งปัญหา (Helpdesk)",
        icon: <ToolOutlined />,
        href: "/helpdesk/tickets",
        section: "Helpdesk",
        phase: 5,
        enabled: true,
        permission: ["helpdesk.tickets.create", "helpdesk.tickets.read"],
      },
      {
        key: "helpdesk-settings",
        label: "ตั้งค่า Helpdesk และ SLA",
        icon: <SettingOutlined />,
        href: "/helpdesk/settings",
        section: "Helpdesk",
        phase: 5,
        enabled: true,
        permission: "helpdesk.config.manage",
      },
      {
        key: "assets",
        label: "ทะเบียนทรัพย์สินไอที",
        icon: <LaptopOutlined />,
        href: "/assets/registry",
        section: "ทรัพย์สิน",
        phase: 5,
        enabled: true,
        permission: "assets.registry.read",
      },
      {
        key: "asset-reports",
        label: "รายงานทรัพย์สิน",
        icon: <FundOutlined />,
        href: "/assets/reports",
        section: "ทรัพย์สิน",
        phase: 5,
        enabled: true,
        permission: "assets.registry.read",
      },
      {
        key: "asset-settings",
        label: "หมวดและสถานที่ทรัพย์สิน",
        icon: <AppstoreOutlined />,
        href: "/assets/settings",
        section: "ทรัพย์สิน",
        phase: 5,
        enabled: true,
        permission: "assets.reference.manage",
      },
      {
        key: "laboratories",
        label: "ห้องปฏิบัติการ",
        icon: <ExperimentOutlined />,
        href: "/laboratories/rooms",
        section: "ห้องปฏิบัติการ",
        phase: 5,
        enabled: true,
        permission: "labs.rooms.read",
      },
      {
        key: "infrastructure",
        label: "ทะเบียนโครงสร้างพื้นฐาน",
        icon: <CloudServerOutlined />,
        href: "/infrastructure/systems",
        section: "โครงสร้างพื้นฐาน",
        phase: 5,
        enabled: true,
        permission: "infrastructure.systems.read",
      },
      {
        key: "incidents",
        label: "เหตุขัดข้อง",
        icon: <HistoryOutlined />,
        href: "/infrastructure/incidents",
        section: "โครงสร้างพื้นฐาน",
        phase: 5,
        enabled: true,
        permission: "infrastructure.systems.read",
      },
      {
        key: "subnets",
        label: "เครือข่ายและ IP",
        icon: <ApartmentOutlined />,
        href: "/infrastructure/subnets",
        section: "โครงสร้างพื้นฐาน",
        phase: 5,
        enabled: true,
        permission: "infrastructure.systems.read",
      },
    ],
  },
  {
    key: "management",
    label: "งบประมาณและผลงาน",
    items: [
      {
        key: "budget",
        label: "แผนงบประมาณ",
        icon: <AccountBookOutlined />,
        href: "/budget/plans",
        section: "งบประมาณ",
        phase: 6,
        enabled: true,
        permission: "budget.plans.read",
      },
      {
        key: "budget-reports",
        label: "สรุปงบประมาณ",
        icon: <PieChartOutlined />,
        href: "/budget/reports",
        section: "งบประมาณ",
        phase: 6,
        enabled: true,
        permission: "budget.plans.read",
      },
      {
        key: "budget-categories",
        label: "หมวดรายจ่าย",
        icon: <TagsOutlined />,
        href: "/budget/categories",
        section: "งบประมาณ",
        phase: 6,
        enabled: true,
        permission: "budget.categories.manage",
      },
      {
        key: "workload",
        label: "ภาระงานบุคลากร",
        icon: <SolutionOutlined />,
        href: "/workload/records",
        section: "ภาระงาน",
        phase: 6,
        enabled: true,
        permission: ["workload.records.record", "workload.records.read", "workload.records.verify"],
      },
      {
        key: "workload-review",
        label: "ตรวจรับภาระงาน",
        icon: <FileDoneOutlined />,
        href: "/workload/review",
        section: "ภาระงาน",
        phase: 6,
        enabled: true,
        permission: "workload.records.verify",
      },
      {
        key: "workload-reports",
        label: "รายงานภาระงาน",
        icon: <BarChartOutlined />,
        href: "/workload/reports",
        section: "ภาระงาน",
        phase: 6,
        enabled: true,
        permission: ["workload.records.record", "workload.records.read", "workload.records.verify"],
      },
      {
        key: "workload-settings",
        label: "เกณฑ์และรอบประเมิน",
        icon: <ControlOutlined />,
        href: "/workload/settings",
        section: "ภาระงาน",
        phase: 6,
        enabled: true,
        permission: "workload.config.manage",
      },
    ],
  },
  {
    key: "schedule",
    label: "ปฏิทินและบำรุงรักษา",
    items: [
      {
        key: "calendar",
        label: "ปฏิทินกลาง",
        icon: <CalendarOutlined />,
        href: "/calendar",
        section: "ปฏิทิน",
        phase: 7,
        enabled: true,
        permission: "calendar.events.read",
      },
      {
        key: "duties",
        label: "ตารางเวร",
        icon: <ClockCircleOutlined />,
        href: "/calendar/duties",
        section: "ปฏิทิน",
        phase: 7,
        enabled: true,
        permission: "calendar.events.read",
      },
      {
        key: "maintenance-schedules",
        label: "บำรุงรักษาเชิงป้องกัน",
        icon: <SyncOutlined />,
        href: "/maintenance/schedules",
        section: "บำรุงรักษา",
        phase: 7,
        enabled: true,
        permission: "maintenance.schedules.read",
      },
    ],
  },
  {
    key: "reporting",
    label: "KPI และรายงาน",
    items: [
      {
        key: "executive",
        label: "แดชบอร์ดผู้บริหาร",
        icon: <DashboardOutlined />,
        href: "/reports/executive",
        section: "ผู้บริหาร",
        phase: 7,
        enabled: true,
        permission: "reports.executive.view",
      },
      {
        key: "kpi",
        label: "ตัวชี้วัด (KPI)",
        icon: <LineChartOutlined />,
        href: "/kpi/targets",
        section: "KPI",
        phase: 7,
        enabled: true,
        permission: "kpi.reports.read",
      },
      {
        key: "kpi-settings",
        label: "ตั้งค่า KPI",
        icon: <ControlOutlined />,
        href: "/kpi/settings",
        section: "KPI",
        phase: 7,
        enabled: true,
        permission: "kpi.config.manage",
      },
      {
        key: "reports",
        label: "รายงานและส่งออก",
        icon: <FileExcelOutlined />,
        href: "/reports",
        section: "รายงาน",
        phase: 7,
        enabled: true,
        permission: ["reports.operational.view", "kpi.reports.read"],
      },
    ],
  },
  {
    key: "system",
    label: "ผู้ดูแลระบบ",
    items: [
      {
        key: "users",
        label: "ผู้ใช้งานและสิทธิ์",
        icon: <IdcardOutlined />,
        href: "/system/users",
        section: "ผู้ใช้และสิทธิ์",
        phase: 2,
        enabled: true,
        permission: "system.users.read",
      },
      {
        key: "roles",
        label: "บทบาทและสิทธิ์",
        icon: <TeamOutlined />,
        href: "/system/roles",
        section: "ผู้ใช้และสิทธิ์",
        phase: 2,
        enabled: true,
        permission: "system.roles.read",
      },
      {
        key: "audit-logs",
        label: "บันทึกการตรวจสอบ",
        icon: <AuditOutlined />,
        href: "/system/audit-logs",
        section: "ตรวจสอบ",
        phase: 2,
        enabled: true,
        permission: "system.audit.read",
      },
      {
        key: "login-history",
        label: "ประวัติเข้าสู่ระบบ",
        icon: <HistoryOutlined />,
        href: "/system/login-history",
        section: "ตรวจสอบ",
        phase: 2,
        enabled: true,
        permission: "system.login_history.read",
      },
      {
        key: "fiscal-years",
        label: "ปีงบประมาณ",
        icon: <CalendarOutlined />,
        href: "/system/fiscal-years",
        section: "ข้อมูลหลัก",
        phase: 3,
        enabled: true,
        permission: "system.fiscal_years.read",
      },
      {
        key: "master-data",
        label: "ข้อมูลหลักกลาง",
        icon: <AppstoreOutlined />,
        href: "/system/master-data",
        section: "ข้อมูลหลัก",
        phase: 3,
        enabled: true,
        permission: "system.master_data.read",
      },
      {
        key: "settings",
        label: "ตั้งค่าระบบ",
        icon: <SettingOutlined />,
        href: "/system/settings",
        section: "ตั้งค่า",
        phase: 8,
        enabled: true,
        permission: "system.settings.manage",
      },
      {
        key: "api-tokens",
        label: "โทเค็น API",
        icon: <ApiOutlined />,
        href: "/system/api-tokens",
        section: "ตั้งค่า",
        phase: 8,
        enabled: true,
        permission: "system.api_tokens.manage",
      },
    ],
  },
];

const allItems = navigation.flatMap((group) => group.items);

/** Filters the navigation for the permissions of the current user. */
export function visibleNavigation(permissions: readonly string[]): NavGroup[] {
  return navigation
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.permission || hasAnyPermission(permissions, [item.permission].flat()),
      ),
    }))
    .filter((group) => group.items.length > 0);
}

export interface RibbonSection {
  label: string;
  items: NavItem[];
}

/** Splits a menu group into its ribbon sections, keeping the item order. */
export function ribbonSections(group: NavGroup): RibbonSection[] {
  const sections = new Map<string, NavItem[]>();
  for (const item of group.items) {
    const label = item.section ?? group.label;
    sections.set(label, [...(sections.get(label) ?? []), item]);
  }
  return Array.from(sections, ([label, items]) => ({ label, items }));
}

function matchesPath(item: NavItem, pathname: string): boolean {
  if (!item.href) return false;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function findNavItem(pathname: string): NavItem | undefined {
  const candidates = allItems.filter((item) => matchesPath(item, pathname));
  return candidates.sort((a, b) => (b.href?.length ?? 0) - (a.href?.length ?? 0))[0];
}

export function findNavGroup(pathname: string): NavGroup | undefined {
  return navigation.find((group) => group.items.some((item) => matchesPath(item, pathname)));
}

/** Pages reached from outside the main menu. */
const STANDALONE_PAGE_LABELS: Readonly<Record<string, string>> = {
  "/profile": "ข้อมูลส่วนตัว",
  "/notifications": "การแจ้งเตือน",
  "/notifications/settings": "การรับอีเมลแจ้งเตือน",
};

export function getPageLabel(pathname: string): string {
  return findNavItem(pathname)?.label ?? STANDALONE_PAGE_LABELS[pathname] ?? "ไม่พบหน้าที่ต้องการ";
}
