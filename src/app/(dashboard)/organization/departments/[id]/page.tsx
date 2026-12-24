import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Col, Row, Space, Tag } from "antd";
import { Paragraph } from "@/components/common/antd";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import {
  getDepartmentDetail,
  listDepartmentOptions,
} from "@/modules/organization/department-service";
import { canManageDepartment } from "@/modules/organization/scope";
import { DepartmentForm } from "@/modules/organization/components/org-forms";
import { ConfirmActionForm } from "@/components/common/ConfirmActionForm";
import {
  deleteDepartmentAction,
  updateDepartmentAction,
} from "@/modules/organization/actions/department-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "รายละเอียดหน่วยงาน",
};

interface DepartmentDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function DepartmentDetailPage({
  params,
  searchParams,
}: DepartmentDetailPageProps) {
  const access = await requirePagePermission(
    "organization.departments.read",
    "/organization/departments",
  );
  const scope = await resolveScopeContext(access);
  const { id } = await params;
  const search = await searchParams;

  const department = await loadOrNotFound(id, () => getDepartmentDetail(id, scope));

  const options = await listDepartmentOptions(scope);
  // The current parent may sit outside a scoped administrator's subtree; it must
  // stay selectable, otherwise saving the form would silently move the unit.
  const parent = department.parent;
  const departments =
    parent && !options.some((option) => option.id === parent.id)
      ? [{ ...parent, parentId: null, isActive: true }, ...options]
      : options;
  const manageable = canManageDepartment(scope, department.id);
  const canUpdate =
    manageable && hasPermission(access.permissions, "organization.departments.update");
  const canDelete =
    manageable && hasPermission(access.permissions, "organization.departments.delete");

  return (
    <>
      <PageHeader
        title={department.name}
        description={`${department.code}${department.shortName ? ` · ${department.shortName}` : ""}`}
        extra={
          <Space>
            {department.isActive ? <Tag color="green">ใช้งาน</Tag> : <Tag>ปิดใช้งาน</Tag>}
            <LinkButton href="/organization/departments" back>
              กลับรายการหน่วยงาน
            </LinkButton>
          </Space>
        }
      />

      {search.created === "1" ? (
        <Alert type="success" showIcon title="สร้างหน่วยงานเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <div className={styles.stack}>
            <SectionCard title="ข้อมูลหน่วยงาน">
              {canUpdate ? (
                <DepartmentForm
                  action={updateDepartmentAction}
                  departments={departments}
                  data={{
                    id: department.id,
                    code: department.code,
                    name: department.name,
                    shortName: department.shortName ?? "",
                    description: department.description ?? "",
                    parentId: department.parentId ?? "",
                    sortOrder: department.sortOrder,
                    isActive: department.isActive,
                  }}
                />
              ) : (
                <Paragraph type="secondary">{department.description || "ไม่มีคำอธิบาย"}</Paragraph>
              )}
            </SectionCard>

            {canDelete ? (
              <SectionCard title="โซนอันตราย">
                <Paragraph type="secondary">
                  ลบได้เฉพาะหน่วยงานที่ไม่มีหน่วยงานย่อย ไม่มีทีม และไม่มีประวัติการดำรงตำแหน่ง
                </Paragraph>
                <ConfirmActionForm
                  action={deleteDepartmentAction}
                  confirmText="ยืนยันลบหน่วยงานนี้? การดำเนินการไม่สามารถย้อนกลับได้"
                  fields={{ departmentId: department.id }}
                  label="ลบหน่วยงาน"
                  danger
                />
              </SectionCard>
            ) : null}
          </div>
        </Col>

        <Col xs={24} xl={11}>
          <div className={styles.stack}>
            <SectionCard title={`หน่วยงานย่อย (${department.children.length})`}>
              <RecordList
                emptyText="ไม่มีหน่วยงานย่อย"
                entries={department.children.map((child) => ({
                  id: child.id,
                  title: <Link href={`/organization/departments/${child.id}`}>{child.name}</Link>,
                  by: child.code,
                }))}
              />
            </SectionCard>

            <SectionCard title={`ทีมงาน (${department.teams.length})`}>
              <RecordList
                emptyText="ยังไม่มีทีมงานในหน่วยงานนี้"
                entries={department.teams.map((team) => ({
                  id: team.id,
                  title: <Link href={`/organization/teams/${team.id}`}>{team.name}</Link>,
                  by: team.code,
                }))}
              />
            </SectionCard>

            <SectionCard title={`บุคลากรปัจจุบัน (${department.currentPersonnel.length})`}>
              <RecordList
                emptyText="ยังไม่มีบุคลากรในหน่วยงานนี้"
                entries={department.currentPersonnel.map((assignment) => ({
                  id: assignment.id,
                  title: (
                    <Link href={`/organization/personnel/${assignment.personnel.id}`}>
                      {assignment.personnel.displayName}
                    </Link>
                  ),
                  by: assignment.position?.name ?? "ไม่ระบุตำแหน่ง",
                }))}
              />
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
