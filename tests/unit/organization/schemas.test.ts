import { describe, expect, it } from "vitest";
import {
  addTeamMemberSchema,
  departmentCreateSchema,
  personnelCreateSchema,
  positionCreateSchema,
  teamCreateSchema,
} from "@/modules/organization/schemas";

const uuid = "123e4567-e89b-12d3-a456-426614174000";

describe("departmentCreateSchema", () => {
  it("uppercases the code and defaults sortOrder/isActive", () => {
    const parsed = departmentCreateSchema.parse({ code: "div_it", name: "ฝ่ายไอที" });
    expect(parsed.code).toBe("DIV_IT");
    expect(parsed.sortOrder).toBe(0);
    expect(parsed.isActive).toBe(true);
  });

  it("rejects invalid codes", () => {
    expect(departmentCreateSchema.safeParse({ code: "1bad", name: "x" }).success).toBe(false);
    expect(departmentCreateSchema.safeParse({ code: "bad code", name: "x" }).success).toBe(false);
  });

  it("treats an empty parent as undefined", () => {
    const parsed = departmentCreateSchema.parse({ code: "ROOT", name: "หน่วยงาน", parentId: "" });
    expect(parsed.parentId).toBeUndefined();
  });
});

describe("positionCreateSchema", () => {
  it("defaults level and active", () => {
    const parsed = positionCreateSchema.parse({ code: "pos_head", name: "หัวหน้าฝ่าย" });
    expect(parsed.code).toBe("POS_HEAD");
    expect(parsed.level).toBe(0);
    expect(parsed.isActive).toBe(true);
  });
});

describe("teamCreateSchema", () => {
  it("requires a department and valid code", () => {
    expect(
      teamCreateSchema.safeParse({ departmentId: uuid, code: "team_net", name: "ทีมเครือข่าย" })
        .success,
    ).toBe(true);
    expect(teamCreateSchema.safeParse({ code: "TEAM", name: "x" }).success).toBe(false);
  });
});

describe("addTeamMemberSchema", () => {
  it("defaults role to MEMBER", () => {
    const parsed = addTeamMemberSchema.parse({ teamId: uuid, personnelId: uuid });
    expect(parsed.role).toBe("MEMBER");
  });

  it("rejects an invalid role", () => {
    expect(
      addTeamMemberSchema.safeParse({ teamId: uuid, personnelId: uuid, role: "OWNER" }).success,
    ).toBe(false);
  });
});

describe("personnelCreateSchema", () => {
  it("parses a valid personnel record and defaults status", () => {
    const parsed = personnelCreateSchema.parse({
      employeeCode: "SRU-CC-001",
      firstName: "สมชาย",
      lastName: "ใจดี",
      departmentId: uuid,
    });

    expect(parsed.status).toBe("ACTIVE");
    expect(parsed.employeeCode).toBe("SRU-CC-001");
  });

  it("only creates personnel as ACTIVE so periods stay consistent", () => {
    expect(
      personnelCreateSchema.safeParse({
        employeeCode: "SRU-CC-002",
        firstName: "สมหญิง",
        lastName: "ใจดี",
        departmentId: uuid,
        status: "RETIRED",
      }).success,
    ).toBe(false);
  });

  it("rejects invalid employee codes and missing names", () => {
    expect(
      personnelCreateSchema.safeParse({
        employeeCode: "มีอักษรไทย",
        firstName: "ก",
        lastName: "ข",
        departmentId: uuid,
      }).success,
    ).toBe(false);

    expect(
      personnelCreateSchema.safeParse({
        employeeCode: "SRU-CC-001",
        firstName: "",
        lastName: "ใจดี",
        departmentId: uuid,
      }).success,
    ).toBe(false);
  });
});
