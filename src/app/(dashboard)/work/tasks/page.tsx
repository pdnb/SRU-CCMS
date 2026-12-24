import type { Metadata } from "next";
import { FilterSelect, ListFilterForm } from "@/components/common/ListFilterForm";
import { LinkButton } from "@/components/common/LinkButton";
import { PageHeader } from "@/components/common/PageHeader";
import { PaginationLinks } from "@/components/common/Pagination";
import { SectionCard } from "@/components/common/SectionCard";
import { pageHref, singleValues } from "@/lib/http/list-params";
import { listDepartmentOptions } from "@/modules/organization/department-service";
import { resolveScopeContext } from "@/modules/organization/scope-service";
import { can } from "@/modules/work-management/access";
import { toOptions } from "@/components/common/field-utils";
import { toTaskTableRows } from "@/modules/work-management/components/table-rows";
import { TaskTable } from "@/modules/work-management/components/work-tables";
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from "@/modules/work-management/labels";
import { requireWorkPage } from "@/modules/work-management/page-access";
import { listProjectOptions } from "@/modules/work-management/project-service";
import { taskListQuerySchema } from "@/modules/work-management/schemas";
import { queryTasks } from "@/modules/work-management/task-query-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "งานและภารกิจ" };

const ALL = { value: "ALL", label: "ทั้งหมด" };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { access, context } = await requireWorkPage("work.tasks.read", "/work/tasks");
  const params = await searchParams;
  const query = taskListQuerySchema.parse(singleValues(params));
  const [result, departments, projects] = await Promise.all([
    queryTasks(context, query),
    resolveScopeContext(access).then(listDepartmentOptions),
    listProjectOptions(context, false),
  ]);

  return (
    <>
      <PageHeader
        title="งานและภารกิจ"
        description="ค้นหา ติดตาม และจัดการงานในขอบเขตของคุณ"
        extra={
          can(context, "work.tasks.create") ? (
            <LinkButton href="/work/tasks/new" type="primary">
              สร้างงาน
            </LinkButton>
          ) : null
        }
      />

      <SectionCard title={`งานทั้งหมด (${result.total})`}>
        <ListFilterForm
          action="/work/tasks"
          search={query.q}
          searchPlaceholder="เลขที่หรือชื่องาน"
          sort={query.sort}
          order={query.order}
          sortOptions={[
            { value: "createdAt", label: "วันที่สร้าง" },
            { value: "dueDate", label: "กำหนดส่ง" },
            { value: "taskNo", label: "เลขที่งาน" },
            { value: "title", label: "ชื่องาน" },
            { value: "priority", label: "ความสำคัญ" },
            { value: "status", label: "สถานะ" },
          ]}
        >
          <FilterSelect
            name="view"
            label="มุมมอง"
            value={query.view}
            options={[
              { value: "all", label: "ทุกงานที่เห็นได้" },
              { value: "mine", label: "งานที่ฉันรับผิดชอบ" },
              { value: "created", label: "งานที่ฉันสร้าง" },
            ]}
          />
          <FilterSelect
            name="status"
            label="สถานะ"
            value={query.status}
            options={[ALL, ...toOptions(TASK_STATUS_LABELS)]}
          />
          <FilterSelect
            name="priority"
            label="ความสำคัญ"
            value={query.priority}
            options={[ALL, ...toOptions(TASK_PRIORITY_LABELS)]}
          />
          <FilterSelect
            name="departmentId"
            label="หน่วยงาน"
            value={query.departmentId ?? ""}
            options={[
              { value: "", label: "ทั้งหมด" },
              ...departments.map((row) => ({ value: row.id, label: row.name })),
            ]}
          />
          <FilterSelect
            name="projectId"
            label="โครงการ"
            value={query.projectId ?? ""}
            options={[
              { value: "", label: "ทั้งหมด" },
              ...projects.map((row) => ({ value: row.id, label: `${row.code} ${row.name}` })),
            ]}
          />
          <FilterSelect
            name="overdue"
            label="กำหนดส่ง"
            value={query.overdue ?? ""}
            options={[
              { value: "", label: "ทั้งหมด" },
              { value: "1", label: "เฉพาะเกินกำหนด" },
            ]}
          />
        </ListFilterForm>
        <TaskTable
          sort={{ by: query.sort, order: query.order }}
          rows={toTaskTableRows(result.rows)}
        />
        <PaginationLinks
          page={result.page}
          totalPages={result.totalPages}
          buildHref={(page) => pageHref("/work/tasks", params, page)}
        />
      </SectionCard>
    </>
  );
}
