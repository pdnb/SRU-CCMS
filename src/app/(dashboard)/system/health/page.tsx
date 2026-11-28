import type { Metadata } from "next";
import { Alert, Descriptions, Space } from "antd";
import { Text } from "@/components/common/antd";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { StatusTag } from "@/components/common/StatusTag";
import { appConfig } from "@/config/app";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { getHealthReport } from "@/services/health/health-service";
import { RefreshButton } from "./RefreshButton";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "สถานะระบบ",
};

export default async function SystemHealthPage() {
  const report = await getHealthReport();
  const isHealthy = report.status === "ok";

  return (
    <>
      <PageHeader
        title="สถานะระบบ"
        description="ตรวจสอบการเชื่อมต่อฐานข้อมูลและ Redis แบบเรียลไทม์"
        extra={<RefreshButton />}
      />

      <Space direction="vertical" size={16} style={{ display: "flex" }}>
        {isHealthy ? (
          <Alert
            type="success"
            showIcon
            message="ระบบทำงานปกติ"
            description="การเชื่อมต่อฐานข้อมูลและ Redis พร้อมใช้งาน"
          />
        ) : (
          <Alert
            type="warning"
            showIcon
            message="ระบบทำงานบางส่วน"
            description="มีบริการอย่างน้อยหนึ่งรายการที่ไม่พร้อมใช้งาน กรุณาตรวจสอบรายละเอียดด้านล่างและบันทึกในระบบ Monitoring"
          />
        )}

        <SectionCard title="ผลการตรวจสอบ">
          <Descriptions
            column={1}
            items={[
              {
                key: "database",
                label: "ฐานข้อมูล PostgreSQL",
                children: (
                  <Space size={8}>
                    <StatusTag status={report.checks.database.status} />
                    <Text type="secondary">ใช้เวลา {report.checks.database.latencyMs} ms</Text>
                  </Space>
                ),
              },
              {
                key: "redis",
                label: "Redis",
                children: (
                  <Space size={8}>
                    <StatusTag status={report.checks.redis.status} />
                    <Text type="secondary">ใช้เวลา {report.checks.redis.latencyMs} ms</Text>
                  </Space>
                ),
              },
            ]}
          />
        </SectionCard>

        <SectionCard title="ข้อมูลระบบ">
          <Descriptions
            column={{ xs: 1, md: 2 }}
            items={[
              {
                key: "status",
                label: "สถานะโดยรวม",
                children: <StatusTag status={report.status} />,
              },
              {
                key: "timestamp",
                label: "เวลาตรวจสอบ",
                children: formatThaiDateTime(report.meta.timestamp),
              },
              { key: "timezone", label: "โซนเวลา", children: report.meta.timezone },
              { key: "version", label: "เวอร์ชัน", children: `v${report.meta.version}` },
              {
                key: "organization",
                label: "หน่วยงาน",
                children: appConfig.organizationTh,
              },
              {
                key: "healthEndpoint",
                label: "Health endpoint",
                children: <Text code>/api/health</Text>,
              },
            ]}
          />
        </SectionCard>
      </Space>
    </>
  );
}
