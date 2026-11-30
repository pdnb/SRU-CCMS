/** The integration API: bearer tokens only, never more than their owner may do. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as getMe } from "@/app/api/v1/me/route";
import { GET as getTasks } from "@/app/api/v1/tasks/route";
import { GET as getTicket } from "@/app/api/v1/tickets/[ticketId]/route";
import { GET as getTickets, POST as postTicket } from "@/app/api/v1/tickets/route";
import { prisma } from "@/lib/db/prisma";
import { getRedis, ensureRedisReady } from "@/lib/redis/client";
import { addTicketComment, createTicket } from "@/modules/helpdesk/ticket-service";
import {
  API_RATE_LIMIT,
  createApiToken,
  listApiTokens,
  revokeApiToken,
} from "@/modules/integration/token-service";
import { seedIdentityData } from "../helpers/seed";
import { as, makeCustomUser } from "../helpers/phase6";
import {
  createWorkWorld,
  makeUser,
  resetDatabaseRows,
  type Member,
  type WorkWorld,
} from "../helpers/work";

let world: WorkWorld;
let integration: Member;
let category: string;

beforeAll(seedIdentityData);
beforeEach(async () => {
  await ensureRedisReady(getRedis());
  const keys = await getRedis().keys("ratelimit:api:*");
  if (keys.length > 0) await getRedis().del(...keys);
  world = await createWorkWorld();
  integration = await makeUser([["SERVICE_USER", "SELF"]]);
  category = (
    await prisma.ticketCategory.create({
      data: { code: "NETWORK", name: "เครือข่าย", departmentId: world.departmentA },
    })
  ).id;
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

const ALL_SCOPES = ["profile:read", "tickets:read", "tickets:create", "tasks:read"] as const;

async function issue(
  userId = integration.userId,
  scopes: readonly string[] = ALL_SCOPES,
  issuer = world.admin,
) {
  return createApiToken(
    { name: "ระบบภายนอก", userId, scopes: [...scopes], expiresInDays: 30 },
    ...(await as(issuer)),
  );
}

const request = (path: string, token?: string, init: RequestInit = {}) =>
  new Request(`http://localhost:3000${path}`, {
    ...init,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      "x-forwarded-for": "198.51.100.7",
      ...(init.headers as Record<string, string> | undefined),
    },
  });

const params = (ticketId: string) => ({ params: Promise.resolve({ ticketId }) });

const ticketBody = () => ({
  title: "ระบบสำรองข้อมูลแจ้งเตือน",
  description: "พื้นที่จัดเก็บใกล้เต็ม",
  categoryId: category,
  priority: "HIGH",
});

const create = (token: string, body: unknown, contentType = "application/json") =>
  postTicket(
    request("/api/v1/tickets", token, {
      method: "POST",
      headers: { "content-type": contentType },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const code = async (response: Response) => (await response.json()).error?.code;

describe("tokens", () => {
  it("stores only a hash and shows the token once", async () => {
    const { id, token } = await issue();

    expect(token).toMatch(/^sruccms_[A-Za-z0-9_-]{43}$/);
    const row = await prisma.apiToken.findUniqueOrThrow({ where: { id } });
    expect(JSON.stringify(row)).not.toContain(token);
    expect(token.startsWith(row.prefix)).toBe(true);
    const [, admin] = await as(world.admin);
    expect(JSON.stringify(await listApiTokens(admin))).not.toContain(row.tokenHash);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "system.api_token.created" },
    });
    expect(JSON.stringify(audit)).not.toContain(token);
  });

  it("needs the management permission", async () => {
    await expect(issue(integration.userId, ALL_SCOPES, world.head.userId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const [actor, head] = await as(world.head.userId);
    await expect(listApiTokens(head)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const { id } = await issue();
    await expect(revokeApiToken(id, actor, head)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("cannot be used to gain permissions the issuer lacks", async () => {
    const issuer = await makeCustomUser(
      "TOKEN_ISSUER",
      ["system.api_tokens.manage"],
      "ALL",
      world.departmentA,
    );

    await expect(issue(world.admin, ["profile:read"], issuer.userId)).rejects.toMatchObject({
      code: "TOKEN_OWNER_TOO_PRIVILEGED",
    });
  });

  it("is only issued for an active account with a bounded lifetime", async () => {
    await prisma.user.update({ where: { id: integration.userId }, data: { status: "INACTIVE" } });
    await expect(issue()).rejects.toMatchObject({ code: "TOKEN_OWNER_UNAVAILABLE" });
    const [actor, admin] = await as(world.admin);
    for (const expiresInDays of [0, 366]) {
      await expect(
        createApiToken(
          { name: "x", userId: world.admin, scopes: ["profile:read"], expiresInDays },
          actor,
          admin,
        ),
      ).rejects.toMatchObject({ code: "INVALID_TOKEN_REQUEST" });
    }
  });
});

describe("authentication", () => {
  it("answers the owner", async () => {
    const { token } = await issue();

    const response = await getMe(request("/api/v1/me", token));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    await expect(response.json()).resolves.toMatchObject({
      data: { id: integration.userId, scopes: expect.arrayContaining(["profile:read"]) },
    });
  });

  it("ignores cookies and rejects missing or malformed credentials", async () => {
    const attempts: Array<Record<string, string>> = [
      { cookie: "authjs.session-token=anything" },
      { authorization: "Basic YWRtaW46YWRtaW4=" },
      { authorization: "Bearer not-a-token" },
    ];
    for (const headers of attempts) {
      const response = await getMe(request("/api/v1/me", undefined, { headers }));
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toContain("Bearer");
    }
  });

  it("stops working when revoked, expired or its owner is disabled", async () => {
    const revoked = await issue();
    await revokeApiToken(revoked.id, ...(await as(world.admin)));
    expect((await getMe(request("/api/v1/me", revoked.token))).status).toBe(401);

    const { token } = await issue();
    await prisma.user.update({ where: { id: integration.userId }, data: { status: "INACTIVE" } });
    expect((await getMe(request("/api/v1/me", token))).status).toBe(401);
  });

  it("limits a token to its scopes", async () => {
    const { token } = await issue(integration.userId, ["profile:read"]);

    const response = await getTickets(request("/api/v1/tickets", token));

    expect(response.status).toBe(403);
    await expect(code(response)).resolves.toBe("INSUFFICIENT_SCOPE");
  });

  it("never exceeds the owner's permissions, whatever the scope says", async () => {
    const { token } = await issue(); // a service user has no task permission

    const response = await getTasks(request("/api/v1/tasks", token));

    expect(response.status).toBe(403);
    await expect(code(response)).resolves.toBe("FORBIDDEN");
  });

  it("slows down a token that calls too often", async () => {
    const { token } = await issue();
    for (let call = 0; call < API_RATE_LIMIT.limit; call += 1) {
      expect((await getMe(request("/api/v1/me", token))).status).toBe(200);
    }

    const response = await getMe(request("/api/v1/me", token));

    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("slows down an address that keeps guessing, without blocking others", async () => {
    const guess = (index: number) =>
      getMe(request("/api/v1/me", `sruccms_${String(index).padStart(43, "x")}`));
    let status = 0;
    for (let index = 0; index < 40 && status !== 429; index += 1) {
      status = (await guess(index)).status;
    }
    expect(status).toBe(429);

    const { token } = await issue();
    const elsewhere = await getMe(
      request("/api/v1/me", token, { headers: { "x-forwarded-for": "203.0.113.9" } }),
    );
    expect(elsewhere.status).toBe(200);
  });
});

describe("tickets", () => {
  it("creates a ticket as the owner and notifies the unit", async () => {
    const { token } = await issue();

    const response = await create(token, ticketBody());

    expect(response.status).toBe(201);
    const { data } = await response.json();
    expect(data.ticketNo).toMatch(/^TKT-\d{4}-\d{6}$/);
    await expect(
      prisma.ticket.findUniqueOrThrow({ where: { id: data.id } }),
    ).resolves.toMatchObject({ requesterId: integration.userId });
    await expect(
      prisma.notification.count({ where: { entityId: data.id, userId: world.head.userId } }),
    ).resolves.toBe(1);
  });

  it("explains invalid input without creating anything", async () => {
    const { token } = await issue();

    const invalid = await create(token, { ...ticketBody(), title: "x" });
    expect(invalid.status).toBe(400);
    await expect(invalid.json()).resolves.toMatchObject({
      error: { code: "VALIDATION_ERROR", fields: { title: expect.any(String) } },
    });
    expect((await create(token, "{not json")).status).toBe(400);
    expect((await create(token, ticketBody(), "text/plain")).status).toBe(415);
    expect((await create(token, { ...ticketBody(), title: "ก".repeat(40_000) })).status).toBe(413);
    await expect(prisma.ticket.count()).resolves.toBe(0);
  });

  it("shows only tickets the owner may see, without internal notes", async () => {
    const { token } = await issue();
    const mine = (await (await create(token, ticketBody())).json()).data.id as string;
    const other = await createTicket(
      { ...ticketBody(), priority: "LOW" },
      ...(await as(world.outsider.userId)),
    );
    await addTicketComment(
      mine,
      { body: "บันทึกภายใน-ลับ", isInternal: true },
      ...(await as(world.head.userId)),
    );

    const list = await (await getTickets(request("/api/v1/tickets?status=ALL", token))).json();
    expect(list.data.map((row: { id: string }) => row.id)).toEqual([mine]);
    expect(list.meta).toMatchObject({ page: 1, total: 1 });

    const detail = await getTicket(request(`/api/v1/tickets/${mine}`, token), params(mine));
    expect(detail.status).toBe(200);
    expect(await detail.text()).not.toContain("ลับ");

    for (const id of [other, crypto.randomUUID(), "not-a-uuid"]) {
      const hidden = await getTicket(request(`/api/v1/tickets/${id}`, token), params(id));
      expect(hidden.status).toBe(404);
    }
  });
});

describe("tasks", () => {
  it("lists tasks within the owner's data scope", async () => {
    const { token } = await issue(world.staff.userId, ["tasks:read"]);
    await prisma.task.create({
      data: {
        taskNo: "TSK-2569-990001",
        title: "งานของหน่วยอื่น",
        departmentId: world.departmentB,
        approvalWorkflowId: world.workflowId,
        status: "PENDING",
        createdById: world.admin,
      },
    });

    const response = await getTasks(request("/api/v1/tasks", token));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ data: [], meta: { total: 0 } });
  });
});
