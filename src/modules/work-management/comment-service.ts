import "server-only";
import type { ActorContext } from "@/modules/identity/user-service";
import type { WorkContext } from "@/modules/work-management/access";
import { requireCan, requireText } from "@/modules/work-management/errors";
import { auditTask, withLockedTask } from "@/modules/work-management/task-transaction";

export async function addComment(
  taskId: string,
  body: string,
  actor: ActorContext,
  context: WorkContext,
): Promise<void> {
  requireCan(context, "work.tasks.comment");

  await withLockedTask(taskId, context, async (tx) => {
    const text = requireText(body, "COMMENT_REQUIRED", "กรุณาพิมพ์ความคิดเห็น");
    const comment = await tx.taskComment.create({
      data: { taskId, authorId: actor.actorUserId, body: text },
    });
    await auditTask(tx, actor, "work.task.commented", taskId, { commentId: comment.id });
  });
}
