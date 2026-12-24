import type { Metadata } from "next";
import { Tag } from "antd";
import { ActionForm } from "@/components/common/ActionForm";
import {
  CheckField,
  SelectField,
  TextField,
  toOptions,
  type Option,
} from "@/components/common/fields";
import { PageHeader } from "@/components/common/PageHeader";
import { RecordList } from "@/components/common/RecordList";
import styles from "@/components/common/records.module.css";
import { SectionCard } from "@/components/common/SectionCard";
import { prisma } from "@/lib/db/prisma";
import {
  saveSlaPolicyAction,
  saveTicketCategoryAction,
} from "@/modules/helpdesk/actions/config-actions";
import { listSlaPolicies, listTicketCategories } from "@/modules/helpdesk/config-service";
import { PRIORITY_LABELS } from "@/modules/helpdesk/labels";
import { allDepartmentOptions } from "@/modules/service-shared/form-options";
import { requireWorkPage } from "@/modules/work-management/page-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "ตั้งค่า Helpdesk และ SLA" };

type Category = Awaited<ReturnType<typeof listTicketCategories>>[number];
type Policy = Awaited<ReturnType<typeof listSlaPolicies>>[number];

function CategoryForm({
  row,
  departments,
  teams,
}: {
  row?: Category;
  departments: Option[];
  teams: Option[];
}) {
  const id = row?.id ?? "new-category";

  return (
    <ActionForm
      action={saveTicketCategoryAction}
      fields={row ? { id: row.id } : {}}
      submitLabel={row ? "บันทึก" : "เพิ่มหมวดหมู่"}
      className={styles.form}
      resetOnSuccess={!row}
    >
      <div className={styles.grid}>
        <TextField id={`${id}-code`} name="code" label="รหัส" required defaultValue={row?.code} />
        <TextField id={`${id}-name`} name="name" label="ชื่อ" required defaultValue={row?.name} />
        <SelectField
          id={`${id}-department`}
          name="departmentId"
          label="หน่วยงานผู้รับเรื่อง"
          options={departments}
          emptyLabel="เลือกหน่วยงาน"
          defaultValue={row?.departmentId ?? ""}
          required
        />
        <SelectField
          id={`${id}-team`}
          name="teamId"
          label="ทีมผู้รับเรื่อง"
          options={teams}
          emptyLabel="ไม่ระบุทีม"
          defaultValue={row?.teamId ?? ""}
        />
        <TextField
          id={`${id}-description`}
          name="description"
          label="คำอธิบาย"
          defaultValue={row?.description ?? ""}
        />
      </div>
      <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked={row?.isActive ?? true} />
    </ActionForm>
  );
}

function PolicyForm({ row, categories }: { row?: Policy; categories: Option[] }) {
  const id = row?.id ?? "new-policy";

  return (
    <ActionForm
      action={saveSlaPolicyAction}
      fields={row ? { id: row.id } : {}}
      submitLabel={row ? "บันทึก" : "เพิ่มนโยบาย"}
      className={styles.form}
      resetOnSuccess={!row}
    >
      <div className={styles.grid}>
        <TextField
          id={`${id}-name`}
          name="name"
          label="ชื่อนโยบาย"
          required
          defaultValue={row?.name}
        />
        <SelectField
          id={`${id}-priority`}
          name="priority"
          label="ความสำคัญ"
          options={toOptions(PRIORITY_LABELS)}
          defaultValue={row?.priority ?? "NORMAL"}
        />
        <SelectField
          id={`${id}-category`}
          name="categoryId"
          label="ใช้กับหมวดหมู่"
          options={categories}
          emptyLabel="ทุกหมวดหมู่ (ค่ากลาง)"
          defaultValue={row?.categoryId ?? ""}
        />
        <TextField
          id={`${id}-response`}
          name="responseMinutes"
          label="ตอบสนองภายใน (นาที)"
          type="number"
          min={1}
          required
          defaultValue={row?.responseMinutes}
        />
        <TextField
          id={`${id}-resolution`}
          name="resolutionMinutes"
          label="แก้ไขภายใน (นาที)"
          type="number"
          min={1}
          required
          defaultValue={row?.resolutionMinutes}
        />
      </div>
      <CheckField name="isActive" label="เปิดใช้งาน" defaultChecked={row?.isActive ?? true} />
    </ActionForm>
  );
}

export default async function HelpdeskSettingsPage() {
  await requireWorkPage("helpdesk.config.manage", "/helpdesk/settings");
  const [categories, policies, departments, teams] = await Promise.all([
    listTicketCategories(),
    listSlaPolicies(),
    allDepartmentOptions(),
    prisma.team.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, department: { select: { name: true } } },
    }),
  ]);
  const teamOptions = teams.map((team) => ({
    value: team.id,
    label: `${team.name} (${team.department.name})`,
  }));
  const categoryOptions = categories.map((row) => ({ value: row.id, label: row.name }));

  return (
    <>
      <PageHeader
        title="ตั้งค่า Helpdesk และ SLA"
        description="เวลา SLA นับต่อเนื่องตลอด 24 ชั่วโมง การแก้นโยบายมีผลกับเรื่องที่แจ้งใหม่หรือจัดประเภทใหม่"
      />
      <div className={styles.stack}>
        <SectionCard title={`หมวดหมู่เรื่องแจ้ง (${categories.length})`}>
          <RecordList
            entries={categories.map((row) => ({
              id: row.id,
              title: (
                <>
                  <strong>{row.name}</strong> · {row.code}{" "}
                  {row.isActive ? null : <Tag>ปิดใช้งาน</Tag>}
                </>
              ),
              by: [row.department.name, row.team?.name].filter(Boolean).join(" · "),
              extra: (
                <details className={styles.disclosure}>
                  <summary>แก้ไข {row.name}</summary>
                  <CategoryForm row={row} departments={departments} teams={teamOptions} />
                </details>
              ),
            }))}
          />
          <div className={styles.section}>
            <strong>เพิ่มหมวดหมู่</strong>
            <CategoryForm departments={departments} teams={teamOptions} />
          </div>
        </SectionCard>

        <SectionCard title={`นโยบาย SLA (${policies.length})`}>
          <RecordList
            entries={policies.map((row) => ({
              id: row.id,
              title: (
                <>
                  <strong>{row.name}</strong> · {PRIORITY_LABELS[row.priority]}{" "}
                  {row.isActive ? null : <Tag>ปิดใช้งาน</Tag>}
                </>
              ),
              by: `${row.category?.name ?? "ทุกหมวดหมู่"} · ตอบสนอง ${row.responseMinutes} นาที / แก้ไข ${row.resolutionMinutes} นาที`,
              extra: (
                <details className={styles.disclosure}>
                  <summary>แก้ไข {row.name}</summary>
                  <PolicyForm row={row} categories={categoryOptions} />
                </details>
              ),
            }))}
          />
          <div className={styles.section}>
            <strong>เพิ่มนโยบาย</strong>
            <PolicyForm categories={categoryOptions} />
          </div>
        </SectionCard>
      </div>
    </>
  );
}
