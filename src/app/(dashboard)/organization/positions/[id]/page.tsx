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
import { formatThaiDate } from "@/lib/datetime/format";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { getPositionDetail } from "@/modules/organization/position-service";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import { PositionForm } from "@/modules/organization/components/org-forms";
import {
  deletePositionAction,
  updatePositionAction,
} from "@/modules/organization/actions/position-actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "รายละเอียดตำแหน่ง",
};

interface PositionDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function PositionDetailPage({
  params,
  searchParams,
}: PositionDetailPageProps) {
  const access = await requirePagePermission(
    "organization.positions.read",
    "/organization/positions",
  );
  const { id } = await params;
  const search = await searchParams;

  const scope = await resolveScopeContext(access);
  const position = await loadOrNotFound(id, () => getPositionDetail(id, scope));

  const canUpdate = hasPermission(access.permissions, "organization.positions.update");
  const canDelete = hasPermission(access.permissions, "organization.positions.delete");

  return (
    <>
      <PageHeader
        title={position.name}
        description={`${position.code} · ระดับ ${position.level}`}
        status={position.isActive ? <Tag color="green">ใช้งาน</Tag> : <Tag>ปิดใช้งาน</Tag>}
        back={{ href: "/organization/positions", label: "กลับรายการตำแหน่ง" }}
        extra={
          <RecordActions
            actions={[
              {
                key: "delete",
                label: "ลบตำแหน่ง",
                danger: true,
                kind: "dialog",
                offered: canDelete,
                content: (
                  <ActionForm
                    action={deletePositionAction}
                    fields={{ positionId: position.id }}
                    submitLabel="ยืนยันลบตำแหน่ง"
                    danger
                    className={styles.form}
                  >
                    <span>ลบได้เฉพาะตำแหน่งที่ไม่มีประวัติการดำรงตำแหน่ง การลบย้อนกลับไม่ได้</span>
                  </ActionForm>
                ),
              },
            ]}
          />
        }
      />

      {search.created === "1" ? (
        <Alert type="success" showIcon title="สร้างตำแหน่งเรียบร้อยแล้ว" style={{ marginBottom: 16 }} />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <div className={styles.stack}>
            <SectionCard
              title="ข้อมูลตำแหน่ง"
              extra={
                canUpdate ? (
                  <ActionPanel label="แก้ไขตำแหน่ง" size="small">
                    <PositionForm
                      action={updatePositionAction}
                      data={{
                        id: position.id,
                        code: position.code,
                        name: position.name,
                        level: position.level,
                        description: position.description ?? "",
                        isActive: position.isActive,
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
                  { key: "code", label: "รหัส", children: position.code },
                  { key: "level", label: "ระดับ", children: position.level },
                  { key: "desc", label: "คำอธิบาย", children: position.description ?? "—" },
                ]}
              />
            </SectionCard>
          </div>
        </Col>

        <Col xs={24} xl={11}>
          <div className={styles.stack}>
            <SectionCard title={`ประวัติการดำรงตำแหน่ง (${position.assignments.length})`}>
              <RecordList
                emptyText="ยังไม่มีประวัติการดำรงตำแหน่ง"
                entries={position.assignments.map((assignment) => ({
                  id: assignment.id,
                  title: (
                    <Link href={`/organization/personnel/${assignment.personnel.id}`}>
                      {assignment.personnel.displayName}
                    </Link>
                  ),
                  by: assignment.department.name,
                  at: `${formatThaiDate(assignment.startDate)} – ${
                    assignment.endDate ? formatThaiDate(assignment.endDate) : "ปัจจุบัน"
                  }`,
                }))}
              />
            </SectionCard>
          </div>
        </Col>
      </Row>
    </>
  );
}
