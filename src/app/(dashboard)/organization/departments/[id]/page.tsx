import { ActionForm } from "@/components/common/ActionForm";
import { RecordActions } from "@/components/common/RecordActions";
import { ActionPanel } from "@/components/common/ActionPanel";
import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Col, Row, Tag, Descriptions } from "antd";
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
        status={department.isActive ? <Tag color="green">ใช้งาน</Tag> : <Tag>ปิดใช้งาน</Tag>}
        back={{ href: "/organization/departments", label: "กลับรายการหน่วยงาน" }}
        extra={
          <RecordActions
            actions={[
              {
                key: "delete",
                label: "ลบหน่วยงาน",
                danger: true,
                kind: "dialog",
                offered: canDelete,
                content: (
                  <ActionForm
                    action={deleteDepartmentAction}
                    fields={{ departmentId: department.id }}
                    submitLabel="ยืนยันลบหน่วยงาน"
                    danger
                    className={styles.form}
                  >
                    <span>
                      ลบได้เฉพาะหน่วยงานที่ไม่มีหน่วยงานย่อย ไม่มีทีม และไม่มีประวัติการดำรงตำแหน่ง การลบย้อนกลับไม่ได้
                    </span>
                  </ActionForm>
                ),
              },
            ]}
          />
        }
      />

      {search.created === "1" ? (
        <Alert type="success" showIcon title="สร้างหน่วยงานเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <div className={styles.stack}>
            <SectionCard
              title="ข้อมูลหน่วยงาน"
              extra={
                canUpdate ? (
                  <ActionPanel label="แก้ไขหน่วยงาน" size="small">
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
                  </ActionPanel>
                ) : null
              }
            >
              <Descriptions
                column={{ xs: 1, md: 2 }}
                size="small"
                items={[
                  { key: "code", label: "รหัส", children: department.code },
                  { key: "short", label: "ชื่อย่อ", children: department.shortName ?? "—" },
                  { key: "parent", label: "หน่วยงานแม่", children: department.parent?.name ?? "—" },
                  { key: "desc", label: "คำอธิบาย", children: department.description ?? "—" },
                ]}
              />
            </SectionCard>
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
