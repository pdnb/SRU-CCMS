import styles from "@/components/common/records.module.css";
import type { Metadata } from "next";
import { Descriptions, Space } from "antd";
import { Text } from "@/components/common/antd";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { StatusTag } from "@/components/common/StatusTag";
import { appConfig } from "@/config/app";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { formatThaiDate, formatThaiDateTime } from "@/lib/datetime/format";
import { getFiscalYear } from "@/lib/datetime/fiscal-year";
import { WorkSummaryCard } from "@/modules/work-management/components/WorkSummaryCard";
import { getHealthReport } from "@/services/health/health-service";
import { fiscalYearLabel } from "@/modules/system/fiscal-year";
import { getCurrentFiscalYear } from "@/modules/system/fiscal-year-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "แดชบอร์ด",
};

export default async function DashboardPage() {
  const access = await requirePagePermission("dashboard.view", "/dashboard");
  const [health, configuredFiscalYear] = await Promise.all([
    getHealthReport(),
    getCurrentFiscalYear(),
  ]);
  const computedFiscalYear = getFiscalYear();
  const fiscalYear = {
    label: configuredFiscalYear
      ? fiscalYearLabel(configuredFiscalYear.year)
      : computedFiscalYear.label,
    start: configuredFiscalYear?.startDate ?? computedFiscalYear.start.toDate(),
    end: configuredFiscalYear?.endDate ?? computedFiscalYear.end.toDate(),
  };

  return (
    <>
      <PageHeader
        title="แดชบอร์ด"
        description="งานของคุณและสถานะระบบของศูนย์คอมพิวเตอร์"
        extra={
          hasPermission(access.permissions, "system.health.read") ? (
            <LinkButton href="/system/health">ดูสถานะระบบโดยละเอียด</LinkButton>
          ) : null
        }
      />

      <div className={styles.stack}>
        <WorkSummaryCard userId={access.id} />
        <SectionCard title="สถานะระบบ">
          <Descriptions
            column={{ xs: 1, md: 2 }}
            items={[
              {
                key: "status",
                label: "สถานะโดยรวม",
                children: <StatusTag status={health.status} />,
              },
              {
                key: "checkedAt",
                label: "เวลาตรวจสอบ",
                children: formatThaiDateTime(health.meta.timestamp),
              },
              {
                key: "database",
                label: "ฐานข้อมูล PostgreSQL",
                children: (
                  <Space>
                    <StatusTag status={health.checks.database.status} />
                    <Text type="secondary">{health.checks.database.latencyMs} ms</Text>
                  </Space>
                ),
              },
              {
                key: "redis",
                label: "Redis",
                children: (
                  <Space>
                    <StatusTag status={health.checks.redis.status} />
                    <Text type="secondary">{health.checks.redis.latencyMs} ms</Text>
                  </Space>
                ),
              },
              {
                key: "fiscalYear",
                label: fiscalYear.label,
                children: `${formatThaiDate(fiscalYear.start)} – ${formatThaiDate(fiscalYear.end)}`,
              },
              { key: "timezone", label: "โซนเวลา", children: health.meta.timezone },
              { key: "organization", label: "หน่วยงาน", children: appConfig.organizationTh },
              {
                key: "version",
                label: "เวอร์ชันระบบ",
                children: `${appConfig.name} v${appConfig.version}`,
              },
            ]}
          />
        </SectionCard>
      </div>
    </>
  );
}
