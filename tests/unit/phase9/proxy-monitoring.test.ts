/** The uptime monitor has no session; the route itself checks its token. */
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import proxy from "@/proxy";

const call = (path: string) => proxy(new NextRequest(`http://localhost:3000${path}`));

describe("proxy and monitoring", () => {
  it("lets the monitoring endpoint through to its own token check", async () => {
    const response = await call("/api/ops/status");

    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it.each(["/api/ops", "/api/ops/status/secret", "/api/ops/other", "/api/me"])(
    "still requires a session for %s",
    async (path) => {
      expect((await call(path)).status).toBe(401);
    },
  );
});
