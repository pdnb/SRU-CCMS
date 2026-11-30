/**
 * Guards the whole attack surface, including code added later: every Server
 * Action and Route Handler must authorize, and a few dangerous constructs must
 * not appear. Behaviour is tested per module; this catches the forgotten one.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = path.resolve("src");

function sources(directory = SRC): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "generated" ? [] : sources(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const files = sources().map((file) => ({
  file: path.relative(SRC, file).replaceAll("\\", "/"),
  text: readFileSync(file, "utf8"),
}));

/** Calls that establish who is asking, from the database or a verified token. */
const GUARDS =
  /\b(workRequest|actorForPermission|requirePermission|requireAnyPermission|requireAuth|getSessionAccess|requireApiUser|actorAndScopeForPermission|handleApi|requireMonitorToken)\s*\(/;

/** Reachable without a session by design. */
const PUBLIC_ACTIONS = new Set([
  "loginAction",
  "googleLoginAction",
  "logoutAction",
  "requestPasswordResetAction",
  "resetPasswordAction",
]);
const PUBLIC_ROUTES = new Set(["app/api/health/route.ts", "app/api/auth/[...nextauth]/route.ts"]);

interface Declared {
  name: string;
  exported: boolean;
  body: string;
}

function functionsOf(file: string, text: string): Declared[] {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found: Declared[] = [];

  for (const statement of tree.statements) {
    const exported =
      ts.canHaveModifiers(statement) &&
      (ts.getModifiers(statement) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

    if (ts.isFunctionDeclaration(statement) && statement.name) {
      found.push({ name: statement.name.text, exported, body: statement.getText() });
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        found.push({
          name: declaration.name.getText(),
          exported,
          body: declaration.getText(),
        });
      }
    }
  }
  return found;
}

/** A function is guarded if it, or a helper in the same file it calls, guards. */
function isGuarded(target: Declared, all: Declared[], seen = new Set<string>()): boolean {
  if (GUARDS.test(target.body)) return true;
  seen.add(target.name);
  return all.some(
    (helper) =>
      !seen.has(helper.name) &&
      new RegExp(`\\b${helper.name}\\s*\\(`).test(target.body) &&
      isGuarded(helper, all, seen),
  );
}

describe("Server Actions", () => {
  const actionFiles = files.filter((entry) => /^\s*["']use server["']/.test(entry.text));

  it("are all found", () => {
    expect(actionFiles.length).toBeGreaterThan(15);
  });

  it("every exported action authorizes the caller", () => {
    const unguarded = actionFiles.flatMap(({ file, text }) => {
      const all = functionsOf(file, text);
      return all
        .filter((fn) => fn.exported && !PUBLIC_ACTIONS.has(fn.name) && !isGuarded(fn, all))
        .map((fn) => `${file}#${fn.name}`);
    });

    expect(unguarded).toEqual([]);
  });

  it("only action modules declare server entry points", () => {
    // An inline "use server" would create an endpoint this test does not see.
    const inline = files.filter((entry) => /^[ \t]+["']use server["'];/m.test(entry.text));
    expect(inline.map((entry) => entry.file)).toEqual([]);
  });
});

describe("Route Handlers", () => {
  const routes = files.filter((entry) => /(^|\/)route\.ts$/.test(entry.file));

  it("every handler authorizes the caller", () => {
    expect(routes.length).toBeGreaterThan(10);
    const unguarded = routes.flatMap(({ file, text }) => {
      if (PUBLIC_ROUTES.has(file)) return [];
      const all = functionsOf(file, text);
      return all
        .filter((fn) => fn.exported && /^(GET|POST|PUT|PATCH|DELETE)$/.test(fn.name))
        .filter((fn) => !isGuarded(fn, all))
        .map((fn) => `${file}#${fn.name}`);
    });

    expect(unguarded).toEqual([]);
  });

  it("cookie-authenticated writes check the origin", () => {
    const missing = routes
      .filter(({ file }) => !file.startsWith("app/api/v1/") && !PUBLIC_ROUTES.has(file))
      .filter(({ text }) => /export (async )?function (POST|PUT|PATCH|DELETE)\b/.test(text))
      .filter(({ text }) => !text.includes("assertSameOrigin("))
      .map(({ file }) => file);

    expect(missing).toEqual([]);
  });
});

describe("dangerous constructs", () => {
  const offenders = (pattern: RegExp) =>
    files.filter((entry) => pattern.test(entry.text)).map((entry) => entry.file);

  it("has no raw SQL built from strings", () => {
    expect(offenders(/\$(queryRawUnsafe|executeRawUnsafe)\b|Prisma\.raw\(/)).toEqual([]);
  });

  it("never injects HTML", () => {
    expect(offenders(/dangerouslySetInnerHTML|\.innerHTML\s*=|\beval\(|new Function\(/)).toEqual(
      [],
    );
  });

  it("keeps server secrets out of client components", () => {
    const leaking = files
      .filter((entry) => /^\s*["']use client["']/.test(entry.text))
      .filter((entry) =>
        /process\.env\.(?!NEXT_PUBLIC_|NODE_ENV)|@\/lib\/(db|validation\/env|redis|mail|queue)/.test(
          entry.text,
        ),
      )
      .map((entry) => entry.file);

    expect(leaking).toEqual([]);
  });
});
