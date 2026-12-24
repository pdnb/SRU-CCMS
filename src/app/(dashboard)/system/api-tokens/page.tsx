import styles from "@/components/common/records.module.css";
import type { Metadata } from "next";
import { ActionForm } from "@/components/common/ActionForm";
import { DataTable } from "@/components/common/DataTable";
import { PageHeader } from "@/components/common/PageHeader";
import { SectionCard } from "@/components/common/SectionCard";
import { formatThaiDateTime } from "@/lib/datetime/format";
import { prisma } from "@/lib/db/prisma";
import { displayNameOf } from "@/modules/identity/access";
import { revokeApiTokenAction } from "@/modules/integration/actions/token-actions";
import { ApiTokenForm } from "@/modules/integration/components/ApiTokenForm";
import { listApiTokens } from "@/modules/integration/token-service";
import { requireWorkPage } from "@/modules/work-management/page-access";
import { userName } from "@/modules/work-management/task-query-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "โทเค็น API" };

const STATES = {
  ACTIVE: { label: "ใช้งานได้", color: "green" },
  EXPIRED: { label: "หมดอายุ", color: "default" },
  REVOKED: { label: "เพิกถอนแล้ว", color: "red" },
} as const;

export default async function ApiTokensPage() {
  const { context } = await requireWorkPage("system.api_tokens.manage", "/system/api-tokens");
  const [tokens, users] = await Promise.all([
    listApiTokens(context),
    prisma.user.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, ...userName.select },
      orderBy: { username: "asc" },
      take: 500,
    }),
  ]);

  return (
    <>
      <PageHeader
        title="โทเค็น API"
        description="สำหรับระบบภายนอกที่เรียก /api/v1 สิทธิ์ของโทเค็นไม่เกินบัญชีเจ้าของ แนะนำให้สร้างบัญชีแยกสำหรับแต่ละระบบ"
      />
      <div className={styles.stack}>
        <SectionCard title="ออกโทเค็นใหม่">
          <ApiTokenForm
            owners={users.map((user) => ({
              value: user.id,
              label: `${displayNameOf(user)}${user.username ? ` (@${user.username})` : ""}`,
            }))}
          />
        </SectionCard>
        <SectionCard title={`โทเค็นทั้งหมด (${tokens.length})`}>
          <DataTable
            minWidth={900}
            emptyText="ยังไม่มีโทเค็น"
            columns={[
              { key: "name", title: "ชื่อ" },
              { key: "scopes", title: "ขอบเขต" },
              { key: "expires", title: "หมดอายุ", width: 180 },
              { key: "used", title: "ใช้ล่าสุด", width: 180 },
              { key: "state", title: "สถานะ", width: 130 },
              { key: "revoke", title: "จัดการ", width: 220 },
            ]}
            rows={tokens.map((token) => ({
              key: token.id,
              cells: {
                name: { text: token.name, sub: `${token.prefix}… · ${token.ownerName}` },
                scopes: token.scopes.join(", "),
                expires: formatThaiDateTime(token.expiresAt),
                used: token.lastUsedAt ? formatThaiDateTime(token.lastUsedAt) : "ยังไม่เคยใช้",
                state: { tags: [STATES[token.state as keyof typeof STATES]] },
                revoke:
                  token.state === "ACTIVE"
                    ? {
                        node: (
                          <ActionForm
                            action={revokeApiTokenAction}
                            fields={{ tokenId: token.id }}
                            submitLabel={`เพิกถอน: ${token.name} (${token.prefix}…)`}
                            confirmText="เพิกถอนโทเค็นนี้? ระบบที่ใช้อยู่จะเรียก API ไม่ได้ทันที"
                            primary={false}
                            danger
                            size="small"
                          />
                        ),
                      }
                    : null,
              },
            }))}
          />
        </SectionCard>
      </div>
    </>
  );
}
