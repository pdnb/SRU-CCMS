import type { Metadata } from "next";
import Link from "next/link";
import { Button, Col, Descriptions, Row, Space } from "antd";
import { Text } from "@/components/common/antd";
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
        description="ภาพรวมสถานะระบบและข้อมูลพื้นฐานของศูนย์คอมพิวเตอร์"
        extra={
          hasPermission(access.permissions, "system.health.read") ? (
            <Link href="/system/health">
              <Button>ดูสถานะระบบโดยละเอียด</Button>
            </Link>
          ) : null
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} xl={6}>
          <SectionCard title="ฐานข้อมูล PostgreSQL">
            <Space orientation="vertical" size={2}>
              <StatusTag status={health.checks.database.status} />
              <Text type="secondary">ตรวจสอบเมื่อ {health.checks.database.latencyMs} ms</Text>
            </Space>
          </SectionCard>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <SectionCard title="Redis">
            <Space orientation="vertical" size={2}>
              <StatusTag status={health.checks.redis.status} />
              <Text type="secondary">ตรวจสอบเมื่อ {health.checks.redis.latencyMs} ms</Text>
            </Space>
          </SectionCard>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <SectionCard title={fiscalYear.label}>
            <Text type="secondary">
              {formatThaiDate(fiscalYear.start)} – {formatThaiDate(fiscalYear.end)}
            </Text>
          </SectionCard>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <SectionCard title="เวอร์ชันระบบ">
            <Space orientation="vertical" size={2}>
              <Text strong>v{appConfig.version}</Text>
              <Text type="secondary">{appConfig.name}</Text>
            </Space>
          </SectionCard>
        </Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col xs={24} xl={14}>
          <SectionCard title="ข้อมูลระบบ">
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
                  key: "timezone",
                  label: "โซนเวลา",
                  children: health.meta.timezone,
                },
                {
                  key: "organization",
                  label: "หน่วยงาน",
                  children: appConfig.organizationTh,
                },
              ]}
            />
          </SectionCard>
        </Col>
        <Col xs={24} xl={10}>
          <WorkSummaryCard userId={access.id} />
        </Col>
      </Row>
    </>
  );
}
