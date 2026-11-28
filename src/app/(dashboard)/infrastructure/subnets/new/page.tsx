import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "antd";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { SubnetForm } from "@/modules/infrastructure/components/SubnetForm";
import { departmentOptions } from "@/modules/service-shared/form-options";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "เพิ่มเครือข่าย" };

export default async function NewSubnetPage() {
  const { context } = await requireWorkPage(
    "infrastructure.systems.manage",
    "/infrastructure/subnets/new",
  );
  const departments = await departmentOptions(context, "infrastructure.systems.manage");

  return (
    <>
      <PageHeader
        title="เพิ่มเครือข่ายย่อย"
        extra={
          <Link href="/infrastructure/subnets">
            <Button>กลับรายการเครือข่าย</Button>
          </Link>
        }
      />
      <SectionCard title="ข้อมูลเครือข่าย">
        <SubnetForm departments={departments} />
      </SectionCard>
    </>
  );
}
