import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { onRequestError } from "@/instrumentation";
import { logger } from "@/lib/logger";
import { assertUploadAllowed, UPLOAD_RATE_LIMIT } from "@/lib/security/upload-limit";
import type { RateLimitStore } from "@/lib/security/rate-limit";

const countingStore = (): RateLimitStore => {
  const counts = new Map<string, number>();
  return {
    incr: async (key) => {
      counts.set(key, (counts.get(key) ?? 0) + 1);
      return counts.get(key)!;
    },
    pexpire: async () => 1,
    pttl: async () => 1000,
  };
};

describe("upload rate limit", () => {
  it("stops one account after the limit without affecting another", async () => {
    const store = countingStore();
    for (let upload = 0; upload < UPLOAD_RATE_LIMIT.limit; upload += 1) {
      await assertUploadAllowed("user-a", store);
    }

    await expect(assertUploadAllowed("user-a", store)).rejects.toMatchObject({
      code: "UPLOAD_RATE_LIMITED",
      httpStatus: 429,
    });
    await expect(assertUploadAllowed("user-b", store)).resolves.toBeUndefined();
  });

  it.each([
    "src/app/api/tasks/[taskId]/attachments/route.ts",
    "src/app/api/tickets/[ticketId]/attachments/route.ts",
    "src/app/api/workload-records/[recordId]/evidence/route.ts",
  ])("guards %s before the body is read", (file) => {
    const source = readFileSync(file, "utf8");
    const guard = source.indexOf("await assertUploadAllowed(");

    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(source.indexOf("await readUploadForm("));
  });
});

describe("unhandled request errors", () => {
  const report = async (path: string) => {
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    await onRequestError(
      new Error("boom"),
      { path, method: "GET", headers: { cookie: "authjs.session-token=secret-cookie" } },
      {
        routerKind: "App Router",
        routePath: "/reset-password",
        routeType: "render",
        revalidateReason: undefined,
      },
    );
    return error;
  };

  it("are logged in the application's structured log with the route", async () => {
    const error = await report("/reports/tasks?fiscalYearId=1");

    expect(error).toHaveBeenCalledOnce();
    expect(error.mock.calls[0]![0]).toMatchObject({
      method: "GET",
      path: "/reports/tasks",
      route: "/reset-password",
      routeType: "render",
    });
  });

  it("never log query strings or headers, which can carry credentials", async () => {
    const error = await report("/reset-password?token=raw-reset-token");

    const logged = JSON.stringify(error.mock.calls);
    expect(logged).not.toContain("raw-reset-token");
    expect(logged).not.toContain("secret-cookie");
  });
});
