import type { Metadata } from "next";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { LaboratoryForm } from "@/modules/laboratory/components/LaboratoryForm";
import {
  departmentOptions,
  locationOptions,
  personnelOptions,
} from "@/modules/service-shared/form-options";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "เพิ่มห้องปฏิบัติการ" };

export default async function NewLaboratoryPage() {
  const { context } = await requireWorkPage("labs.rooms.manage", "/laboratories/rooms/new");
  const [departments, locations, personnel] = await Promise.all([
    departmentOptions(context, "labs.rooms.manage"),
    locationOptions(),
    personnelOptions(),
  ]);

  return (
    <>
      <PageHeader
        title="เพิ่มห้องปฏิบัติการ"
        extra={
          <LinkButton href="/laboratories/rooms" back>
            กลับรายการห้อง
          </LinkButton>
        }
      />
      <SectionCard title="ข้อมูลห้อง">
        <LaboratoryForm departments={departments} locations={locations} personnel={personnel} />
      </SectionCard>
    </>
  );
}
