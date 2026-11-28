import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";
import { MAX_UPLOAD_BYTES, MULTIPART_OVERHEAD_BYTES } from "@/lib/storage/limits";

describe("upload size limits", () => {
  // The proxy truncates silently, so its buffer must exceed our own limit.
  it("lets the proxy buffer a maximum-size upload completely", () => {
    const configured = String(nextConfig.experimental?.proxyClientMaxBodySize);
    const megabytes = Number(/^(\d+)mb$/.exec(configured)?.[1]);

    expect(megabytes * 1024 * 1024).toBeGreaterThan(MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD_BYTES);
  });
});
