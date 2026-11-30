import { apiData, handleApi } from "@/modules/integration/api-handler";
import { requireCan } from "@/modules/work-management/errors";
import { taskListQuerySchema } from "@/modules/work-management/schemas";
import { queryTasks } from "@/modules/work-management/task-query-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleApi(request, "tasks:read", async ({ context }) => {
    requireCan(context, "work.tasks.read");
    const query = taskListQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const result = await queryTasks(context, query);

    return apiData(
      result.rows.map((row) => ({
        id: row.id,
        taskNo: row.taskNo,
        title: row.title,
        status: row.status,
        priority: row.priority,
        progress: row.progress,
        dueDate: row.dueDate,
        overdue: row.overdue,
        departmentName: row.departmentName,
        primaryName: row.primaryName,
      })),
      { meta: { page: query.page, pageSize: query.pageSize, total: result.total } },
    );
  });
}
