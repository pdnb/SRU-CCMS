import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "antd";
import { DataTable } from "@/components/common/DataTable";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { listSubnets } from "@/modules/infrastructure/infra-query-service";
import { can } from "@/modules/work-management/access";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "เครือข่ายและ IP" };

export default async function SubnetsPage() {
  const { context } = await requireWorkPage(
    "infrastructure.systems.read",
    "/infrastructure/subnets",
  );
  const subnets = await listSubnets(context);

  return (
    <>
      <PageHeader
        title="เครือข่ายและการจัดสรร IP"
        description="ทะเบียนเครือข่ายย่อยและหมายเลข IP"
        extra={
          can(context, "infrastructure.systems.manage") ? (
            <Link href="/infrastructure/subnets/new">
              <Button type="primary">เพิ่มเครือข่าย</Button>
            </Link>
          ) : null
        }
      />
      <SectionCard title={`เครือข่ายย่อย (${subnets.length})`}>
        <DataTable
          emptyText="ยังไม่มีเครือข่ายในขอบเขตของคุณ"
          columns={[
            { key: "name", title: "เครือข่าย" },
            { key: "cidr", title: "CIDR", width: 200 },
            { key: "gateway", title: "Gateway", width: 170 },
            { key: "vlan", title: "VLAN", width: 80, align: "right" },
            { key: "used", title: "IP ที่ใช้อยู่", width: 120, align: "right" },
          ]}
          rows={subnets.map((subnet) => ({
            key: subnet.id,
            cells: {
              name: {
                text: subnet.name,
                href: `/infrastructure/subnets/${subnet.id}`,
                sub: `${subnet.code} · ${subnet.department.name}`,
                tags: subnet.isActive ? [] : [{ label: "ปิดใช้งาน" }],
              },
              cidr: subnet.cidr,
              gateway: subnet.gateway,
              vlan: subnet.vlanId,
              used: subnet._count.addresses,
            },
          }))}
        />
      </SectionCard>
    </>
  );
}
