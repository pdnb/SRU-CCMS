import type { Metadata } from "next";
import { Alert } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { registerAssetAction } from "@/modules/asset-management/actions/asset-actions";
import {
  AssetDetailFields,
  CustodyFields,
} from "@/modules/asset-management/components/asset-fields";
import { listAssetCategories } from "@/modules/asset-management/reference-service";
import {
  departmentOptions,
  locationOptions,
  personnelOptions,
} from "@/modules/service-shared/form-options";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ขึ้นทะเบียนทรัพย์สิน" };

export default async function NewAssetPage() {
  const { context } = await requireWorkPage("assets.registry.manage", "/assets/registry/new");
  const [categories, departments, locations, personnel] = await Promise.all([
    listAssetCategories(true),
    departmentOptions(context, "assets.registry.manage"),
    locationOptions(),
    personnelOptions(),
  ]);

  return (
    <>
      <PageHeader
        title="ขึ้นทะเบียนทรัพย์สิน"
        description="ระบบออกรหัสทรัพย์สินให้อัตโนมัติและแก้ไขไม่ได้"
        extra={
          <LinkButton href="/assets/registry" back>
            กลับทะเบียน
          </LinkButton>
        }
      />
      <SectionCard title="ข้อมูลทรัพย์สิน">
        {categories.length === 0 || departments.length === 0 ? (
          <Alert
            type="warning"
            showIcon
            title="ยังขึ้นทะเบียนไม่ได้"
            description="ต้องมีหมวดหมู่ทรัพย์สินที่เปิดใช้งาน และหน่วยงานในขอบเขตของคุณ"
          />
        ) : (
          <ActionForm action={registerAssetAction} submitLabel="ขึ้นทะเบียน" className={styles.form}>
            <AssetDetailFields
              categories={categories.map((row) => ({ value: row.id, label: row.name }))}
            />
            <CustodyFields departments={departments} locations={locations} personnel={personnel} />
          </ActionForm>
        )}
      </SectionCard>
    </>
  );
}
