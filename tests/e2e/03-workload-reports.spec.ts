/** Workload verification, then reports and exports that must match the database. */
import { readFileSync } from "node:fs";
import readXlsx from "read-excel-file/node";
import { act, button, db, expect, open, reveal, test } from "./support/app";

const TITLE = "อบรมการใช้งานอีเมลมหาวิทยาลัย";
const today = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

test("workload is recorded, submitted and verified", async ({ as }) => {
  const staff = await as("staff");
  const head = await as("head");

  await open(staff, "/workload/records/new");
  const option = async (name: string, includes: string) =>
    (await staff.locator(`select[name="${name}"] option`).allInnerTexts()).find((label) =>
      label.includes(includes),
    )!;
  await staff.selectOption('select[name="periodId"]', {
    label: await option("periodId", "รอบประเมินทดสอบ"),
  });
  await staff.selectOption('select[name="itemId"]', {
    label: await option("itemId", "เป็นวิทยากรอบรม"),
  });
  await staff.fill('input[name="title"]', TITLE);
  await staff.fill('input[name="activityDate"]', today());
  await staff.fill('input[name="quantity"]', "3");
  await Promise.all([
    staff.waitForURL(/\/workload\/records\/[0-9a-f-]{36}/),
    button(staff, "บันทึกร่าง").click(),
  ]);
  const url = new URL(staff.url()).pathname;
  await reveal(staff, "ส่งตรวจ");
  await act(staff, "ส่งตรวจ");
  await expect(button(staff, "ส่งตรวจ")).toBeHidden();

  await open(head, "/notifications?view=unread");
  await head.getByRole("button", { name: /มีภาระงานรอตรวจรับ/ }).click();
  await head.waitForURL(`**${url}`);
  await reveal(head, "บันทึกผลการตรวจ");
  const decision = head.locator('[name="decision"]').first();
  if ((await decision.evaluate((node) => node.tagName)) === "SELECT") {
    await decision.selectOption("VERIFY");
  } else {
    await head.check('input[name="decision"][value="VERIFY"]');
  }
  await act(head, "บันทึกผลการตรวจ");
  await expect(button(head, "บันทึกผลการตรวจ")).toBeHidden();

  const [row] = await db<{ status: string; total_score: string }>(
    "select status, total_score from workload_records where title = $1",
    [TITLE],
  );
  expect(row).toEqual({ status: "VERIFIED", total_score: "7.50" });
});

test("the dashboard and an exported report match the database", async ({ as }) => {
  const admin = await as("admin");

  await open(admin, "/reports/executive");
  const card = admin
    .locator(".ant-card")
    .filter({ has: admin.locator(".ant-card-head-title", { hasText: "งานและภารกิจ" }) })
    .first();
  const total = await card
    .locator(".ant-statistic")
    .filter({ has: admin.locator(".ant-statistic-title", { hasText: /^งานทั้งหมด$/ }) })
    .locator(".ant-statistic-content")
    .innerText();
  const stored = await db<{ task_no: string }>("select task_no from tasks order by task_no");
  expect(total.trim()).toBe(String(stored.length));

  await open(admin, "/reports/tasks");
  const [file] = await Promise.all([
    admin.waitForEvent("download"),
    admin.getByRole("link", { name: "ดาวน์โหลด Excel" }).click(),
  ]);
  const sheet = (await readXlsx(readFileSync(await file.path())))[0] as unknown as {
    data?: unknown[][];
  };
  const rows = sheet.data ?? (sheet as unknown as unknown[][]);
  const text = JSON.stringify(rows);
  for (const { task_no } of stored) expect(text).toContain(task_no);

  const pdf = await Promise.all([
    admin.waitForEvent("download"),
    admin.getByRole("link", { name: "ดาวน์โหลด PDF" }).click(),
  ]);
  expect(
    readFileSync(await pdf[0].path())
      .subarray(0, 5)
      .toString(),
  ).toBe("%PDF-");
});
