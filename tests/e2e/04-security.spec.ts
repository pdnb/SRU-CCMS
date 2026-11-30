/** Access control, headers, password reset by mail and the integration API. */
import { button, db, expect, open, signInPage, test, waitForMail } from "./support/app";
import { emailOf, PASSWORD, USERS } from "./support/env";

test("anonymous visitors are turned away from pages and APIs", async ({ page, request }) => {
  for (const path of ["/dashboard", "/system/users", "/notifications", "/reports/executive"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login\?callbackUrl=/);
  }
  for (const path of ["/api/me", "/api/system/users", "/api/v1/me", "/api/v1/tickets"]) {
    expect((await request.get(path)).status(), path).toBe(401);
  }
});

test("pages carry the security headers and a per-request script nonce", async ({ request }) => {
  const first = await request.get("/login");
  const headers = first.headers();

  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["strict-transport-security"]).toContain("max-age=");
  expect(headers["x-powered-by"]).toBeUndefined();
  const csp = headers["content-security-policy"]!;
  for (const rule of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'"]) {
    expect(csp).toContain(rule);
  }
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
  const nonce = (value: string) => /'nonce-([^']+)'/.exec(value)?.[1];
  const second = (await request.get("/login")).headers()["content-security-policy"]!;
  expect(nonce(csp)).not.toBe(nonce(second));
});

test("login cannot be used to redirect to another site", async ({ page }) => {
  await page.goto("/login?callbackUrl=https://evil.example/steal");
  await page.fill('input[name="username"]', USERS.requester);
  await page.fill('input[name="password"]', PASSWORD);
  await button(page, "เข้าสู่ระบบ").click();

  await page.waitForURL(/localhost:\d+\/(dashboard|forbidden|helpdesk)/);
  expect(new URL(page.url()).hostname).toBe("localhost");
});

test("a failed login does not say whether the account exists", async ({ page, consoleErrors }) => {
  const message = async (username: string) => {
    await signInPage(page, username, "wrong-password-123");
    const alert = page.locator(".ant-alert-error").first();
    await expect(alert).toBeVisible();
    return alert.innerText();
  };

  expect(await message(USERS.resetter)).toBe(await message("nobody-here"));
  consoleErrors.length = 0;
});

test("a lower role is refused administration pages", async ({ as }) => {
  const staff = await as("staff");
  for (const path of ["/system/users", "/system/settings", "/system/api-tokens", "/kpi/settings"]) {
    await staff.goto(path);
    await expect(staff, path).toHaveURL(/\/forbidden/);
  }
});

test("a forgotten password is reset through the emailed link", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.fill('input[name="identifier"]', emailOf(USERS.resetter));
  await button(page, "สร้างลิงก์ตั้งรหัสผ่านใหม่").click();

  const mail = await waitForMail(emailOf(USERS.resetter), "reset-password?token=");
  const link = /http:\/\/localhost:\d+\/reset-password\?token=[A-Za-z0-9_-]+/.exec(mail.text)![0];
  const next = "Fresh-Scratch-Pass-8832";

  await page.goto(link);
  await page.fill('input[name="newPassword"]', next);
  await page.fill('input[name="confirmPassword"]', next);
  await button(page, "บันทึกรหัสผ่านใหม่").click();
  await expect(page.getByText(/สำเร็จ|เรียบร้อย/).first()).toBeVisible();

  const used = await db<{ n: string }>(
    "select count(*) as n from password_reset_tokens where used_at is null",
  );
  expect(used[0]!.n).toBe("0");
  await signInPage(page, USERS.resetter, next);
  await page.waitForURL(/\/dashboard|\/forbidden|\/helpdesk/);
});

test("an issued API token works until it is revoked", async ({ as, request }) => {
  const admin = await as("admin");
  await open(admin, "/system/api-tokens");
  await admin.fill('input[name="name"]', "ระบบทดสอบ");
  const owners = await admin.locator('select[name="userId"] option').allInnerTexts();
  await admin.selectOption('select[name="userId"]', {
    label: owners.find((label) => label.includes(USERS.requester))!,
  });
  await admin.check('input[name="scopes"][value="tickets:read"]');
  await button(admin, "ออกโทเค็น").click();
  const token = (await admin.getByTestId("api-token-secret").innerText()).trim();
  const authorization = { authorization: `Bearer ${token}` };

  const list = await request.get("/api/v1/tickets", { headers: authorization });
  expect(list.status()).toBe(200);
  expect((await list.json()).meta.total).toBe(1);
  expect((await request.get("/api/v1/me", { headers: authorization })).status()).toBe(403);

  await admin.reload();
  await expect(admin.getByText(token)).toHaveCount(0);
  await admin.getByRole("button", { name: /^เพิกถอน: ระบบทดสอบ/ }).click();
  await expect(admin.getByText("เพิกถอนแล้ว").first()).toBeVisible();
  expect((await request.get("/api/v1/tickets", { headers: authorization })).status()).toBe(401);
});

test("the administrator sees the worker running and no failed mail", async ({ as }) => {
  const admin = await as("admin");
  await open(admin, "/system/settings");
  await expect(admin.getByText(/Worker ทำงานอยู่/)).toBeVisible();
  await expect(admin.getByText("ไม่มีอีเมลที่ส่งไม่สำเร็จ")).toBeVisible();
  await button(admin, "บันทึกการตั้งค่า").click();
  await expect(admin.getByText("บันทึกการตั้งค่าแล้ว")).toBeVisible();
});
