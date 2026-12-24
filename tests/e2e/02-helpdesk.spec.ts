/** A ticket tracked end to end between requester, manager and technician. */
import { act, button, choose, db, expect, open, test, waitForMail } from "./support/app";
import { emailOf, USERS } from "./support/env";

const TITLE = "อินเทอร์เน็ตห้องปฏิบัติการใช้งานไม่ได้";
/** Rendered as text: it must never become markup. */
const HOSTILE = '<img src=x onerror="window.__xss=1">';

test("a helpdesk ticket is filed, worked and confirmed", async ({ as }) => {
  const requester = await as("requester");
  const head = await as("head");
  const staff = await as("staff");
  let ticketUrl = "";

  await test.step("the requester files a ticket", async () => {
    await open(requester, "/helpdesk/tickets/new");
    await requester.fill('input[name="title"]', TITLE);
    await requester.fill('textarea[name="description"]', HOSTILE);
    await choose(requester, "categoryId", "เครือข่าย");
    await Promise.all([
      requester.waitForURL(/\/helpdesk\/tickets\/[0-9a-f-]{36}/),
      button(requester, "ส่งเรื่อง").click(),
    ]);
    ticketUrl = new URL(requester.url()).pathname;
    await expect(requester.getByText(HOSTILE).first()).toBeVisible();
    expect(await requester.evaluate(() => "__xss" in window)).toBe(false);
  });

  await test.step("the unit's manager is told and assigns it", async () => {
    await waitForMail(emailOf(USERS.head), TITLE);
    await open(head, ticketUrl);
    await button(head, "มอบหมายผู้รับผิดชอบ").click();
    await choose(head, "personnelId", "สมหญิง");
    await act(head, "มอบหมาย");
    await expect(head.getByText("สมหญิง ใจดี").first()).toBeVisible();
    await waitForMail(emailOf(USERS.staff), TITLE);
  });

  await test.step("the technician starts and resolves", async () => {
    await open(staff, ticketUrl);
    await act(staff, "เริ่มดำเนินการ");
    await button(staff, "บันทึกผลการแก้ไข").click();
    await staff.fill('textarea[name="resolution"]', "เปลี่ยนสวิตช์ตัวที่เสีย");
    await act(staff, "บันทึกว่าแก้ไขแล้ว");
    await expect(button(staff, "บันทึกว่าแก้ไขแล้ว")).toBeHidden();
    await expect(button(staff, "บันทึกผลการแก้ไข")).toBeHidden();
    await waitForMail(emailOf(USERS.requester), "รอผู้แจ้งยืนยัน");
  });

  await test.step("the requester confirms and rates the work", async () => {
    await open(requester, ticketUrl);
    await button(requester, "ยืนยันผลการแก้ไข").click();
    await requester.getByRole("radio", { name: "5 ดีมาก" }).click();
    await act(requester, "ยืนยันว่าใช้งานได้ ปิดเรื่อง");
    await expect(button(requester, "ยืนยันว่าใช้งานได้ ปิดเรื่อง")).toBeHidden();
    await expect(button(requester, "ยืนยันผลการแก้ไข")).toBeHidden();

    const [row] = await db<{ status: string; satisfaction_rating: number }>(
      "select status, satisfaction_rating from tickets where title = $1",
      [TITLE],
    );
    expect(row).toEqual({ status: "CLOSED", satisfaction_rating: 5 });
  });
});
