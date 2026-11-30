/** Assign → report → submit → review → return → complete, with notifications. */
import { act, button, db, expect, open, reveal, test, waitForMail } from "./support/app";
import { emailOf, USERS } from "./support/env";

const TITLE = "ตรวจสอบสวิตช์อาคารเรียน";

test("a task goes from assignment to verified completion", async ({ as }) => {
  const head = await as("head");
  const staff = await as("staff");
  let taskUrl = "";

  await test.step("the head creates and assigns a task", async () => {
    await open(head, "/work/tasks/new");
    await head.fill('input[name="title"]', TITLE);
    await head.fill('input[name="minEvidenceCount"]', "0");
    await head.selectOption('select[name="primaryId"]', { label: await personLabel(head) });
    await Promise.all([
      head.waitForURL(/\/work\/tasks\/[0-9a-f-]{36}/),
      button(head, "สร้างงาน").click(),
    ]);
    taskUrl = new URL(head.url()).pathname;
  });

  await test.step("the assignee is notified in the app and by email", async () => {
    await open(staff, "/dashboard");
    await staff.getByRole("link", { name: /การแจ้งเตือน ยังไม่อ่าน 1 รายการ/ }).click();
    await staff.getByRole("button", { name: /คุณได้รับมอบหมายงาน/ }).click();
    await staff.waitForURL(`**${taskUrl}`);
    await waitForMail(emailOf(USERS.staff), TITLE);
  });

  await test.step("the assignee starts, reports progress and submits", async () => {
    await button(staff, "เริ่มดำเนินการ").click();
    await expect(button(staff, "บันทึกความคืบหน้า")).toBeVisible();
    await reveal(staff, "บันทึกความคืบหน้า");
    await staff.fill('input[name="progress"]', "60");
    await staff.fill('textarea[name="note"]', "เปลี่ยนสายและตรวจพอร์ตแล้ว");
    await act(staff, "บันทึกความคืบหน้า");
    await expect(staff.getByText("เปลี่ยนสายและตรวจพอร์ตแล้ว").first()).toBeVisible();
    await reveal(staff, "ส่งงานให้ตรวจ");
    await act(staff, "ส่งงานให้ตรวจ");
    await expect(button(staff, "ส่งงานให้ตรวจ")).toBeHidden();
  });

  const decide = async (decision: "APPROVE" | "RETURN", comment: string) => {
    await open(head, "/notifications?view=unread");
    await head
      .getByRole("button", { name: /มีงานรอตรวจรับ/ })
      .first()
      .click();
    await head.waitForURL(`**${taskUrl}`);
    await reveal(head, "บันทึกผลการตรวจ");
    await head.check(`input[name="decision"][value="${decision}"]`);
    await head.fill('textarea[name="comment"]', comment);
    await act(head, "บันทึกผลการตรวจ");
    await expect(button(head, "บันทึกผลการตรวจ")).toBeHidden();
  };

  await test.step("the reviewer returns it, and the assignee resubmits", async () => {
    await decide("RETURN", "ขอภาพถ่ายตู้อุปกรณ์");
    await waitForMail(emailOf(USERS.staff), "งานถูกส่งกลับให้แก้ไข");
    await open(staff, taskUrl);
    await act(staff, "เริ่มแก้ไขงาน");
    await reveal(staff, "ส่งงานให้ตรวจ");
    await act(staff, "ส่งงานให้ตรวจ");
    await expect(button(staff, "ส่งงานให้ตรวจ")).toBeHidden();
  });

  await test.step("approval completes the task and keeps its history", async () => {
    await decide("APPROVE", "ครบถ้วน");
    const [row] = await db<{ status: string; rounds: string }>(
      `select status, (select count(distinct round) from task_approvals a where a.task_id = t.id) as rounds
         from tasks t where title = $1`,
      [TITLE],
    );
    expect(row).toEqual({ status: "COMPLETED", rounds: "2" });
    await open(staff, "/notifications");
    await expect(staff.getByRole("button", { name: /งานได้รับการตรวจรับแล้ว/ })).toBeVisible();
    await button(staff, "ทำเครื่องหมายว่าอ่านแล้วทั้งหมด").click();
    await expect(staff.getByText("ยังไม่อ่าน 0 รายการ")).toBeVisible();
  });
});

async function personLabel(page: import("@playwright/test").Page): Promise<string> {
  const labels = await page.locator('select[name="primaryId"] option').allInnerTexts();
  return labels.find((label) => label.includes("สมหญิง"))!;
}
