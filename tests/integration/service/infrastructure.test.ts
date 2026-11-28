import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import {
  addIncidentNote,
  cancelIncident,
  closeIncident,
  investigateIncident,
  reopenIncident,
  reportIncident,
  resolveIncident,
  updateIncident,
} from "@/modules/infrastructure/incident-service";
import {
  allocateIp,
  releaseIp,
  saveSubnet,
  type SubnetInput,
} from "@/modules/infrastructure/ip-service";
import {
  cancelSystemMaintenance,
  completeSystemMaintenance,
  openSystemMaintenance,
} from "@/modules/infrastructure/maintenance-service";
import {
  getIncidentDetail,
  getSystemDetail,
  queryIncidents,
  querySystems,
} from "@/modules/infrastructure/infra-query-service";
import { incidentListQuerySchema, systemListQuerySchema } from "@/modules/infrastructure/schemas";
import { saveSystem, type SystemInput } from "@/modules/infrastructure/system-service";
import { seedIdentityData } from "../helpers/seed";
import { as, createServiceWorld, resetDatabaseRows, type ServiceWorld } from "../helpers/service";
import { day } from "../helpers/work";

let world: ServiceWorld;
let server: string;

const at = (time: string) => new Date(`2026-11-02T${time}:00+07:00`);

const systemInput = (overrides: Partial<SystemInput> = {}): SystemInput => ({
  code: "SRV01",
  name: "เครื่องแม่ข่ายหลัก",
  type: "SERVER",
  status: "OPERATIONAL",
  criticality: "HIGH",
  departmentId: world.departmentA,
  ownerPersonnelId: world.staff.personnelId,
  ...overrides,
});

const system = async (overrides: Partial<SystemInput> = {}, id: string | null = null) =>
  saveSystem(id, systemInput(overrides), ...(await as(world.head.userId)));

const report = async (userId = world.staff.userId, systemId = server) =>
  reportIncident(
    {
      systemId,
      title: "เซิร์ฟเวอร์ไม่ตอบสนอง",
      description: "เข้าระบบทะเบียนไม่ได้",
      severity: "HIGH",
      occurredAt: at("08:00"),
    },
    ...(await as(userId)),
    at("08:10"),
  );

const incident = (id: string) => prisma.infrastructureIncident.findUniqueOrThrow({ where: { id } });

const subnetInput = (overrides: Partial<SubnetInput> = {}): SubnetInput => ({
  code: "LAN_A",
  name: "เครือข่ายอาคาร ก",
  cidr: "192.168.10.0/24",
  gateway: "192.168.10.1",
  vlanId: 10,
  departmentId: world.departmentA,
  isActive: true,
  ...overrides,
});

const subnet = async (overrides: Partial<SubnetInput> = {}, id: string | null = null) =>
  saveSubnet(id, subnetInput(overrides), ...(await as(world.head.userId)));

const allocate = async (subnetId: string, address: string, systemId?: string) =>
  allocateIp(subnetId, { address, status: "ASSIGNED", systemId }, ...(await as(world.head.userId)));

beforeAll(seedIdentityData);
beforeEach(async () => {
  world = await createServiceWorld();
  server = await system();
});
afterAll(async () => {
  await resetDatabaseRows();
  await prisma.$disconnect();
});

describe("system registry", () => {
  it("is limited to managers of the responsible department", async () => {
    await expect(system({ code: "SRV02", departmentId: world.departmentB })).rejects.toMatchObject({
      code: "OUT_OF_SCOPE",
    });
    await expect(
      saveSystem(null, systemInput({ code: "SRV02" }), ...(await as(world.staff.userId))),
    ).rejects.toMatchObject({ httpStatus: 403 });
  });

  it("rejects a duplicate code", async () => {
    await expect(system()).rejects.toMatchObject({ code: "DUPLICATE_SYSTEM" });
  });

  it("lets a service run on a host, but nothing else", async () => {
    const service = await system({
      code: "REG",
      type: "SERVICE",
      hostSystemId: server,
      serviceUrl: "https://reg.sru.ac.th",
    });

    expect(service).toEqual(expect.any(String));
    await expect(
      system({ code: "SW1", type: "NETWORK_EQUIPMENT", hostSystemId: server }),
    ).rejects.toMatchObject({ code: "INVALID_HOST" });
    await expect(
      system({ code: "APP2", type: "SERVICE", hostSystemId: service }),
    ).rejects.toMatchObject({ code: "INVALID_HOST" });
  });

  it("only stores web addresses as service links", async () => {
    await expect(
      system({ code: "BAD", type: "SERVICE", serviceUrl: "javascript:alert(1)" }),
    ).rejects.toMatchObject({ code: "INVALID_URL" });
  });

  it("refuses to retire a system that is still in use", async () => {
    const net = await subnet();
    const address = await allocate(net, "192.168.10.10", server);
    const retire = () => system({ status: "RETIRED" }, server);

    await expect(retire()).rejects.toMatchObject({ code: "SYSTEM_IN_USE" });
    await releaseIp(address, ...(await as(world.head.userId)));
    const open = await report();
    await expect(retire()).rejects.toMatchObject({ code: "SYSTEM_IN_USE" });
    await cancelIncident(open, "แจ้งผิด", ...(await as(world.head.userId)));
    await expect(retire()).resolves.toBe(server);
  });

  it("is visible to its unit and its owner only", async () => {
    const seen = async (userId: string) =>
      (await querySystems((await as(userId))[1], systemListQuerySchema.parse({}))).total;

    await expect(seen(world.head.userId)).resolves.toBe(1);
    await expect(seen(world.staff.userId)).resolves.toBe(1);
    await expect(seen(world.colleague.userId)).resolves.toBe(0);
    await expect(seen(world.auditor.userId)).resolves.toBe(1);
    await expect(seen(world.requester)).resolves.toBe(0);
  });
});

describe("IP address management", () => {
  it("rejects a bad network, a bad gateway and overlapping networks", async () => {
    await expect(subnet({ cidr: "192.168.10.5/24" })).rejects.toMatchObject({
      code: "INVALID_CIDR",
    });
    await expect(subnet({ gateway: "10.0.0.1" })).rejects.toMatchObject({
      code: "INVALID_GATEWAY",
    });
    await subnet();
    await expect(
      subnet({ code: "LAN_B", cidr: "192.168.0.0/16", gateway: undefined }),
    ).rejects.toMatchObject({ code: "SUBNET_OVERLAP" });
  });

  it("allocates only usable addresses inside the network", async () => {
    const net = await subnet();

    await expect(allocate(net, "192.168.11.5")).rejects.toMatchObject({
      code: "IP_OUTSIDE_SUBNET",
    });
    await expect(allocate(net, "192.168.10.255")).rejects.toMatchObject({ code: "IP_RESERVED" });
    await expect(allocate(net, "not-an-ip")).rejects.toMatchObject({ code: "INVALID_IP" });
    await expect(allocate(net, "192.168.10.20")).resolves.toEqual(expect.any(String));
  });

  it("never gives one address out twice, and keeps the history of releases", async () => {
    const net = await subnet();
    const first = await allocate(net, "192.168.10.20");

    await expect(allocate(net, "192.168.10.20")).rejects.toMatchObject({ code: "IP_IN_USE" });
    await releaseIp(first, ...(await as(world.head.userId)));
    await allocate(net, "192.168.10.20");

    await expect(prisma.ipAddress.count({ where: { subnetId: net } })).resolves.toBe(2);
    await expect(releaseIp(first, ...(await as(world.head.userId)))).rejects.toMatchObject({
      code: "IP_ALREADY_RELEASED",
    });
  });

  it("lets only one of two simultaneous allocations win", async () => {
    const net = await subnet();
    const results = await Promise.allSettled([
      allocate(net, "192.168.10.30"),
      allocate(net, "192.168.10.30"),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("recognises two spellings of one IPv6 address", async () => {
    const net = await subnet({ code: "V6", cidr: "2001:db8:10::/64", gateway: undefined });
    await allocate(net, "2001:db8:10::1");

    await expect(allocate(net, "2001:DB8:10:0:0:0:0:1")).rejects.toMatchObject({
      code: "IP_IN_USE",
    });
  });

  it("keeps the database guard even if the service is bypassed", async () => {
    const net = await subnet();

    await expect(
      prisma.ipAddress.create({
        data: { subnetId: net, address: "10.9.9.9", allocatedById: world.admin },
      }),
    ).rejects.toThrow(/outside its subnet/);
  });

  it("does not move a network that has addresses", async () => {
    const net = await subnet();
    await allocate(net, "192.168.10.20");

    await expect(
      subnet({ cidr: "192.168.20.0/24", gateway: undefined }, net),
    ).rejects.toMatchObject({ code: "SUBNET_IN_USE" });
  });
});

describe("infrastructure incidents", () => {
  it("records an incident with a unique number and timeline", async () => {
    const first = await report();
    const second = await report();

    expect((await incident(first)).incidentNo).toBe("INC-2570-000001");
    expect((await incident(second)).incidentNo).toBe("INC-2570-000002");
    await expect(
      prisma.infrastructureIncidentUpdate.findMany({ where: { incidentId: first } }),
    ).resolves.toEqual([
      expect.objectContaining({ toStatus: "OPEN", authorId: world.staff.userId }),
    ]);
  });

  it("is traceable from detection to closure", async () => {
    const id = await report();
    const staff = await as(world.staff.userId);
    const head = await as(world.head.userId);

    await investigateIncident(id, "ตรวจสอบแหล่งจ่ายไฟ", ...staff, at("08:20"));
    await addIncidentNote(id, "สั่งอะไหล่", ...staff, at("08:30"));
    await resolveIncident(
      id,
      { resolution: "เปลี่ยนแหล่งจ่ายไฟ", resolvedAt: at("09:00") },
      ...staff,
      at("09:05"),
    );
    await closeIncident(id, "แหล่งจ่ายไฟเสื่อมตามอายุ", ...head, at("10:00"));

    const detail = await getIncidentDetail(id, head[1]);
    expect(detail.updates.map((entry) => entry.toStatus)).toEqual([
      "OPEN",
      "INVESTIGATING",
      "INVESTIGATING",
      "RESOLVED",
      "CLOSED",
    ]);
    expect(detail.incident).toMatchObject({
      status: "CLOSED",
      resolvedAt: at("09:00"),
      rootCause: "แหล่งจ่ายไฟเสื่อมตามอายุ",
    });
    expect(detail.durationMinutes).toBe(60);
  });

  it("validates times, resolution and root cause", async () => {
    const id = await report();
    const head = await as(world.head.userId);

    await expect(
      resolveIncident(id, { resolution: "แก้แล้ว", resolvedAt: at("07:00") }, ...head, at("09:00")),
    ).rejects.toMatchObject({ code: "INVALID_RESOLVED_TIME" });
    await expect(
      resolveIncident(id, { resolution: " ", resolvedAt: at("09:00") }, ...head, at("09:00")),
    ).rejects.toMatchObject({ code: "RESOLUTION_REQUIRED" });
    await resolveIncident(id, { resolution: "แก้", resolvedAt: at("09:00") }, ...head, at("09:00"));
    await expect(closeIncident(id, " ", ...head)).rejects.toMatchObject({
      code: "ROOT_CAUSE_REQUIRED",
    });
    await expect(
      reportIncident(
        {
          systemId: server,
          title: "อนาคต",
          description: "ยังไม่เกิด",
          severity: "LOW",
          occurredAt: at("12:00"),
        },
        ...head,
        at("09:00"),
      ),
    ).rejects.toMatchObject({ code: "DATE_IN_FUTURE" });
  });

  it("can recur, and is frozen once closed", async () => {
    const id = await report();
    const head = await as(world.head.userId);
    const resolve = () =>
      resolveIncident(id, { resolution: "รีสตาร์ต", resolvedAt: at("09:00") }, ...head, at("09:00"));

    await resolve();
    await reopenIncident(id, "อาการกลับมา", ...head);
    expect(await incident(id)).toMatchObject({ status: "INVESTIGATING", resolvedAt: null });
    await resolve();
    await closeIncident(id, "ซอฟต์แวร์มีหน่วยความจำรั่ว", ...head);

    await expect(addIncidentNote(id, "เพิ่มเติม", ...head)).rejects.toMatchObject({
      code: "INCIDENT_CLOSED",
    });
    await expect(
      prisma.infrastructureIncident.update({ where: { id }, data: { rootCause: "อื่น" } }),
    ).rejects.toThrow(/immutable/);
    await expect(
      prisma.infrastructureIncidentUpdate.deleteMany({ where: { incidentId: id } }),
    ).rejects.toThrow(/append-only/);
  });

  it("reserves closing, cancelling and reassessment for incident managers", async () => {
    const id = await report();
    const staff = await as(world.staff.userId);

    await expect(cancelIncident(id, "แจ้งผิด", ...staff)).rejects.toMatchObject({
      httpStatus: 403,
    });
    await expect(updateIncident(id, { severity: "LOW" }, ...staff)).rejects.toMatchObject({
      httpStatus: 403,
    });
    await updateIncident(
      id,
      { severity: "CRITICAL", impact: "ลงทะเบียนเรียนไม่ได้" },
      ...(await as(world.head.userId)),
    );
    expect(await incident(id)).toMatchObject({ severity: "CRITICAL" });
  });

  it("is hidden from people with no responsibility for the system", async () => {
    const id = await report();

    await expect(report(world.colleague.userId)).rejects.toMatchObject({
      code: "SYSTEM_NOT_FOUND",
    });
    await expect(
      getIncidentDetail(id, (await as(world.colleague.userId))[1]),
    ).rejects.toMatchObject({ code: "INCIDENT_NOT_FOUND" });
    await expect(report(world.auditor.userId)).rejects.toMatchObject({ httpStatus: 403 });
    const list = await queryIncidents(
      (await as(world.auditor.userId))[1],
      incidentListQuerySchema.parse({ status: "ACTIVE", severity: "HIGH" }),
    );
    expect(list.total).toBe(1);
  });

  it("appears in the history of the affected system", async () => {
    const id = await report();

    const detail = await getSystemDetail(server, (await as(world.head.userId))[1]);

    expect(detail.incidents.map((row) => row.id)).toEqual([id]);
  });
});

describe("infrastructure maintenance records", () => {
  const open = async (incidentId?: string, systemId = server) =>
    openSystemMaintenance(
      systemId,
      { type: "CORRECTIVE", title: "เปลี่ยนอะไหล่", startedOn: day("2026-11-02"), incidentId },
      ...(await as(world.head.userId)),
    );

  it("records work with cost and result, then freezes it", async () => {
    const id = await open(await report());
    const head = await as(world.head.userId);
    await completeSystemMaintenance(
      id,
      { completedOn: day("2026-11-03"), result: "เรียบร้อย", cost: "3200.00" },
      ...head,
    );

    const record = await prisma.infrastructureMaintenance.findUniqueOrThrow({ where: { id } });
    expect(record).toMatchObject({ status: "COMPLETED", closedById: world.head.userId });
    await expect(cancelSystemMaintenance(id, "ยกเลิก", ...head)).rejects.toMatchObject({
      code: "MAINTENANCE_CLOSED",
    });
    await expect(prisma.infrastructureMaintenance.delete({ where: { id } })).rejects.toThrow(
      /immutable/,
    );
  });

  it("only links incidents of the same system", async () => {
    const other = await system({ code: "SRV09" });
    const id = await report();

    await expect(open(id, other)).rejects.toMatchObject({ code: "INCIDENT_MISMATCH" });
  });
});
