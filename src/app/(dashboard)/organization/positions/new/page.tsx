import type { Metadata } from "next";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { PositionForm } from "@/modules/organization/components/org-forms";
import { createPositionAction } from "@/modules/organization/actions/position-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "สร้างตำแหน่ง",
};

export default async function NewPositionPage() {
  await requirePagePermission("organization.positions.create", "/organization/positions/new");

  return (
    <>
      <PageHeader
        title="สร้างตำแหน่ง"
        description="เพิ่มตำแหน่งงานใหม่"
        back={{ href: "/organization/positions", label: "กลับรายการตำแหน่ง" }}
      />
      <SectionCard>
        <PositionForm action={createPositionAction} />
      </SectionCard>
    </>
  );
}
