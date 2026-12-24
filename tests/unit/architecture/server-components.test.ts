/**
 * Regression guard for a React Server Components pitfall that neither tsc, the
 * production build nor an HTTP status check reports: in a Server Component, an
 * import from a "use client" package is only a client reference, so dot access
 * such as `<Typography.Text>` is `undefined` and the page crashes at render.
 * Server Components must import these from `@/components/common/antd` instead.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../../../src", import.meta.url));

const isClientModule = (source: string) => /^\s*["']use client["']/.test(source);

const serverComponents = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx") && !file.startsWith("generated"))
  .map((file) => ({ file, source: readFileSync(path.join(SRC, file), "utf8") }))
  .filter(({ source }) => !isClientModule(source));

function antdImports(source: string): string[] {
  return [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']antd["']/g)]
    .flatMap((match) => match[1]!.split(","))
    .map((name) => name.trim())
    .filter((name) => name && !name.startsWith("type "));
}

describe("Server Components and Ant Design", () => {
  it("scans the application's server components", () => {
    expect(serverComponents.length).toBeGreaterThan(20);
  });

  it("never dot-access an Ant Design compound component", () => {
    const offenders = serverComponents.flatMap(({ file, source }) =>
      antdImports(source)
        .filter((name) => new RegExp(`\\b${name}\\.[A-Z]`).test(source))
        .map((name) => `${file}: ${name}.*`),
    );

    expect(offenders).toEqual([]);
  });

  // Fails `next build` only: the entry point calls `createContext` as it loads.
  it("takes icons from the client re-export", () => {
    const offenders = serverComponents
      .filter(({ source }) => /from\s*["']@ant-design\/icons["']/.test(source))
      .map(({ file }) => file.replaceAll("\\", "/"))
      // Imported by client components only, so it is never part of the server build.
      .filter((file) => file !== "config/navigation.tsx");

    expect(offenders).toEqual([]);
  });
});

describe("nonce-based Content-Security-Policy", () => {
  // A prerendered page is built without the per-request nonce, so production CSP
  // blocks every script on it. The root layout must opt the whole app out.
  it("renders every route per request", () => {
    const layout = readFileSync(path.join(SRC, "app", "layout.tsx"), "utf8");

    expect(layout).toMatch(/export const dynamic = "force-dynamic"/);
  });
});
