import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "antd";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { SystemForm } from "@/modules/infrastructure/components/SystemForm";
import { loadSystemFormOptions } from "@/modules/infrastructure/form-options-service";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ขึ้นทะเบียนระบบ" };

export default async function NewSystemPage() {
  const { context } = await requireWorkPage(
    "infrastructure.systems.manage",
    "/infrastructure/systems/new",
  );
  const options = await loadSystemFormOptions(context);

  return (
    <>
      <PageHeader
        title="ขึ้นทะเบียนระบบ"
        extra={
          <Link href="/infrastructure/systems">
            <Button>กลับทะเบียน</Button>
          </Link>
        }
      />
      <SectionCard title="ข้อมูลระบบ">
        <SystemForm options={options} />
      </SectionCard>
    </>
  );
}
