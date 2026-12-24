import { activeCell } from "@/components/common/field-utils";
import { DataTable } from "@/components/common/DataTable";
import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import { Space, Tag } from "antd";
import { Paragraph } from "@/components/common/antd";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { listMasterData } from "@/modules/system/master-data-service";
import {
  MasterDataCategoryForm,
  MasterDataItemForm,
} from "@/modules/system/components/system-forms";
import {
  MasterDataCategoryEditForm,
  MasterDataItemEditForm,
} from "@/modules/system/components/master-data-edit-forms";
import { ConfirmActionForm } from "@/components/common/ConfirmActionForm";
import {
  deleteCategoryAction,
  deleteItemAction,
  updateCategoryAction,
  updateItemAction,
} from "@/modules/system/actions/master-data-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ข้อมูลหลักกลาง",
};

export default async function MasterDataPage() {
  const access = await requirePagePermission("system.master_data.read", "/system/master-data");
  const categories = await listMasterData();
  const canManage = hasPermission(access.permissions, "system.master_data.manage");

  return (
    <>
      <PageHeader
        title="ข้อมูลหลักกลาง"
        description="หมวดหมู่และรายการข้อมูลอ้างอิงที่ใช้ร่วมกันทั้งระบบ"
        extra={
          canManage ? (
            <ActionPanel label="เพิ่มหมวดหมู่ข้อมูลหลัก" type="primary">
              <MasterDataCategoryForm />
            </ActionPanel>
          ) : null
        }
      />

      {categories.map((category) => (
        <div key={category.id} style={{ marginBottom: 16 }}>
          <SectionCard
            title={
              <Space>
                <span>{category.name}</span>
                <Tag>{category.code}</Tag>
                {category.isSystem ? <Tag color="gold">ระบบ</Tag> : null}
              </Space>
            }
            extra={
              canManage ? (
                <Space wrap size={8}>
                  <ActionPanel label="แก้ไขหมวดหมู่" size="small">
                    <MasterDataCategoryEditForm
                      action={updateCategoryAction}
                      lockCode={category.isSystem}
                      category={{
                        id: category.id,
                        code: category.code,
                        name: category.name,
                        description: category.description ?? "",
                      }}
                    />
                  </ActionPanel>
                  <ActionPanel
                    label="เพิ่มรายการ"
                    title={`เพิ่มรายการใน ${category.name}`}
                    size="small"
                  >
                    <MasterDataItemForm categoryId={category.id} />
                  </ActionPanel>
                  {!category.isSystem ? (
                    <ConfirmActionForm
                      action={deleteCategoryAction}
                      confirmText="ยืนยันลบหมวดหมู่นี้และรายการทั้งหมด?"
                      fields={{ categoryId: category.id }}
                      label="ลบหมวดหมู่"
                      danger
                      size="small"
                    />
                  ) : null}
                </Space>
              ) : null
            }
          >
            {category.description ? (
              <Paragraph type="secondary">{category.description}</Paragraph>
            ) : null}

            <DataTable
              minWidth={820}
              emptyText="ยังไม่มีรายการ"
              columns={[
                { key: "label", title: "รายการ" },
                { key: "value", title: "ค่า", width: 180 },
                { key: "order", title: "ลำดับ", width: 90, align: "right" },
                { key: "status", title: "สถานะ", width: 120 },
                ...(canManage ? [{ key: "manage", title: "จัดการ", width: 250 }] : []),
              ]}
              rows={category.items.map((item) => ({
                key: item.id,
                cells: {
                  label: { text: item.label, sub: item.code },
                  value: item.value,
                  order: item.sortOrder,
                  status: activeCell(item.isActive),
                  manage: canManage
                    ? {
                        node: (
                          <Space size={8} wrap>
                            <ActionPanel label="แก้ไข" title={`แก้ไข ${item.code}`} size="small">
                              <MasterDataItemEditForm
                                action={updateItemAction}
                                lockCode={category.isSystem}
                                item={{
                                  id: item.id,
                                  categoryId: category.id,
                                  code: item.code,
                                  label: item.label,
                                  value: item.value ?? "",
                                  sortOrder: item.sortOrder,
                                  isActive: item.isActive,
                                }}
                              />
                            </ActionPanel>
                            <ConfirmActionForm
                              action={updateItemAction}
                              confirmText={
                                item.isActive ? "ยืนยันปิดใช้งานรายการนี้?" : "ยืนยันเปิดใช้งานรายการนี้?"
                              }
                              fields={{
                                itemId: item.id,
                                categoryId: category.id,
                                code: item.code,
                                label: item.label,
                                value: item.value ?? "",
                                sortOrder: String(item.sortOrder),
                                isActive: item.isActive ? "false" : "true",
                              }}
                              label={item.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                              size="small"
                            />

                            {!category.isSystem ? (
                              <ConfirmActionForm
                                action={deleteItemAction}
                                confirmText="ยืนยันลบรายการนี้?"
                                fields={{ itemId: item.id }}
                                label="ลบ"
                                size="small"
                                danger
                              />
                            ) : null}
                          </Space>
                        ),
                      }
                    : null,
                },
              }))}
            />
          </SectionCard>
        </div>
      ))}
    </>
  );
}
