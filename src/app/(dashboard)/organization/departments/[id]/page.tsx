import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Button, Col, Row, Space, Tag } from "antd";
import { Paragraph, Text } from "@/components/common/antd";
import { PageHeader } from "@/components/common/PageHeader";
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
            <Link href="/organization/departments">
              <Button>กลับรายการหน่วยงาน</Button>
            </Link>
          </Space>
        }
      />

      {search.created === "1" ? (
        <Alert
          type="success"
          showIcon
          message="สร้างหน่วยงานเรียบร้อยแล้ว"
          style={{ marginBottom: 16 }}
        />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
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
            <div style={{ marginTop: 16 }}>
              <SectionCard title="โซนอันตราย">
                <Paragraph type="secondary" style={{ fontSize: 13 }}>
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
            </div>
          ) : null}
        </Col>

        <Col xs={24} xl={11}>
          <SectionCard title={`หน่วยงานย่อย (${department.children.length})`}>
            {department.children.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 2 }}>
                {department.children.map((child) => (
                  <li key={child.id}>
                    <Link href={`/organization/departments/${child.id}`}>{child.name}</Link>{" "}
                    <Text type="secondary">({child.code})</Text>
                  </li>
                ))}
              </ul>
            ) : (
              <Text type="secondary">ไม่มีหน่วยงานย่อย</Text>
            )}
          </SectionCard>

          <div style={{ marginTop: 16 }}>
            <SectionCard title={`ทีมงาน (${department.teams.length})`}>
              {department.teams.length > 0 ? (
                <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 2 }}>
                  {department.teams.map((team) => (
                    <li key={team.id}>
                      <Link href={`/organization/teams/${team.id}`}>{team.name}</Link>{" "}
                      <Text type="secondary">({team.code})</Text>
                    </li>
                  ))}
                </ul>
              ) : (
                <Text type="secondary">ยังไม่มีทีมงานในหน่วยงานนี้</Text>
              )}
            </SectionCard>
          </div>

          <div style={{ marginTop: 16 }}>
            <SectionCard title={`บุคลากรปัจจุบัน (${department.currentPersonnel.length})`}>
              {department.currentPersonnel.length > 0 ? (
                <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 2 }}>
                  {department.currentPersonnel.map((assignment) => (
                    <li key={assignment.id}>
                      <Link href={`/organization/personnel/${assignment.personnel.id}`}>
                        {assignment.personnel.displayName}
                      </Link>
                      <Text type="secondary">
                        {" · "}
                        {assignment.position?.name ?? "ไม่ระบุตำแหน่ง"}
                      </Text>
                    </li>
                  ))}
                </ul>
              ) : (
                <Text type="secondary">ยังไม่มีบุคลากรในหน่วยงานนี้</Text>
              )}
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
