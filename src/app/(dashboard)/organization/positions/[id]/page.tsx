import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Button, Col, Row, Space, Tag } from "antd";
import { Paragraph, Text } from "@/components/common/antd";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDate } from "@/lib/datetime/format";
import { loadOrNotFound } from "@/lib/http/load-or-not-found";
import { requirePagePermission } from "@/lib/auth/page-guard";
import { hasPermission } from "@/modules/identity/permissions";
import { getPositionDetail } from "@/modules/organization/position-service";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import { PositionForm } from "@/modules/organization/components/org-forms";
import { ConfirmActionForm } from "@/components/common/ConfirmActionForm";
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
        extra={
          <Space>
            {position.isActive ? <Tag color="green">ใช้งาน</Tag> : <Tag>ปิดใช้งาน</Tag>}
            <Link href="/organization/positions">
              <Button>กลับรายการตำแหน่ง</Button>
            </Link>
          </Space>
        }
      />

      {search.created === "1" ? (
        <Alert
          type="success"
          showIcon
          message="สร้างตำแหน่งเรียบร้อยแล้ว"
          style={{ marginBottom: 16 }}
        />
      ) : null}

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <SectionCard title="ข้อมูลตำแหน่ง">
            {canUpdate ? (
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
            ) : (
              <Paragraph type="secondary">{position.description || "ไม่มีคำอธิบาย"}</Paragraph>
            )}
          </SectionCard>

          {canDelete ? (
            <div style={{ marginTop: 16 }}>
              <SectionCard title="โซนอันตราย">
                <Paragraph type="secondary" style={{ fontSize: 13 }}>
                  ลบได้เฉพาะตำแหน่งที่ไม่มีประวัติการดำรงตำแหน่ง
                </Paragraph>
                <ConfirmActionForm
                  action={deletePositionAction}
                  confirmText="ยืนยันลบตำแหน่งนี้?"
                  fields={{ positionId: position.id }}
                  label="ลบตำแหน่ง"
                  danger
                />
              </SectionCard>
            </div>
          ) : null}
        </Col>

        <Col xs={24} xl={11}>
          <SectionCard title={`ประวัติการดำรงตำแหน่ง (${position.assignments.length})`}>
            {position.assignments.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.9 }}>
                {position.assignments.map((assignment) => (
                  <li key={assignment.id}>
                    <Link href={`/organization/personnel/${assignment.personnel.id}`}>
                      {assignment.personnel.displayName}
                    </Link>
                    <Text type="secondary">
                      {" · "}
                      {assignment.department.name}
                      {" · "}
                      {formatThaiDate(assignment.startDate)}
                      {assignment.endDate ? ` – ${formatThaiDate(assignment.endDate)}` : " – ปัจจุบัน"}
                    </Text>
                  </li>
                ))}
              </ul>
            ) : (
              <Text type="secondary">ยังไม่มีประวัติการดำรงตำแหน่ง</Text>
            )}
          </SectionCard>
        </Col>
      </Row>
    </>
  );
}
