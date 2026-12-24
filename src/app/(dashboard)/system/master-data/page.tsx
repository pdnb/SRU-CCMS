import type { Metadata } from "next";
import { Space, Tag } from "antd";
import { Paragraph, Text, Title } from "@/components/common/antd";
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
import styles from "@/components/common/records.module.css";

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
      <PageHeader title="ข้อมูลหลักกลาง" description="หมวดหมู่และรายการข้อมูลอ้างอิงที่ใช้ร่วมกันทั้งระบบ" />

      {canManage ? (
        <div style={{ marginBottom: 16 }}>
          <SectionCard title="เพิ่มหมวดหมู่ข้อมูลหลัก">
            <MasterDataCategoryForm />
          </SectionCard>
        </div>
      ) : null}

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
              canManage && !category.isSystem ? (
                <ConfirmActionForm
                  action={deleteCategoryAction}
                  confirmText="ยืนยันลบหมวดหมู่นี้และรายการทั้งหมด?"
                  fields={{ categoryId: category.id }}
                  label="ลบหมวดหมู่"
                  danger
                  size="small"
                />
              ) : null
            }
          >
            {category.description ? (
              <Paragraph type="secondary">{category.description}</Paragraph>
            ) : null}

            {canManage ? (
              <details className={styles.disclosure}>
                <summary>แก้ไขหมวดหมู่</summary>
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
              </details>
            ) : null}

            <div
              className={styles.tableScroll}
              tabIndex={0}
              role="group"
              aria-label="ตารางข้อมูล เลื่อนแนวนอนได้"
            >
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>รหัส</th>
                    <th>ชื่อรายการ</th>
                    <th>ค่า</th>
                    <th>ลำดับ</th>
                    <th>สถานะ</th>
                    {canManage ? <th>จัดการ</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {category.items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.code}</td>
                      <td>{item.label}</td>
                      <td>{item.value ?? "—"}</td>
                      <td>{item.sortOrder}</td>
                      <td>{item.isActive ? <Tag color="green">ใช้งาน</Tag> : <Tag>ปิดใช้งาน</Tag>}</td>
                      {canManage ? (
                        <td>
                          <Space size={4} wrap>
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
                          <details className={styles.disclosure}>
                            <summary>แก้ไข {item.code}</summary>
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
                          </details>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                  {category.items.length === 0 ? (
                    <tr>
                      <td colSpan={canManage ? 6 : 5}>
                        <Text type="secondary">ยังไม่มีรายการ</Text>
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            {canManage ? (
              <div className={styles.section}>
                <Title level={5}>เพิ่มรายการ</Title>
                <MasterDataItemForm categoryId={category.id} />
              </div>
            ) : null}
          </SectionCard>
        </div>
      ))}
    </>
  );
}
