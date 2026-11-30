import { describe, expect, it, vi } from "vitest";
import { authLogger } from "@/lib/auth/logger";
import { logger } from "@/lib/logger";

/** The shape of an Auth.js error: a `type` and sometimes a structured cause. */
const authError = (type: string, cause?: Record<string, unknown>) =>
  Object.assign(new Error(type, cause ? { cause } : undefined), { type });

const spies = () => ({
  error: vi.spyOn(logger, "error").mockImplementation(() => undefined),
  warn: vi.spyOn(logger, "warn").mockImplementation(() => undefined),
  debug: vi.spyOn(logger, "debug").mockImplementation(() => undefined),
});

describe("Auth.js logging", () => {
  it.each([authError("CredentialsSignin"), authError("AccessDenied")])(
    "does not report an expected refusal as a fault (%s)",
    (refusal) => {
      const log = spies();

      authLogger.error!(refusal);

      expect(log.error).not.toHaveBeenCalled();
      expect(log.warn).not.toHaveBeenCalled();
      expect(log.debug).toHaveBeenCalledOnce();
    },
  );

  it("reports a real fault through the application logger", () => {
    const log = spies();

    authLogger.error!(authError("CallbackRouteError"));

    expect(log.error).toHaveBeenCalledOnce();
    expect(log.error.mock.calls[0]![0]).toMatchObject({ authError: "CallbackRouteError" });
  });

  it("never copies provider data, which can hold tokens, into the log", () => {
    const log = spies();
    const fault = authError("CallbackRouteError", {
      err: new Error("bad request"),
      access_token: "secret-access-token",
    });

    authLogger.error!(fault);

    expect(JSON.stringify(log.error.mock.calls)).not.toContain("secret-access-token");
  });

  it("forwards warnings and drops debug output with its payload", () => {
    const log = spies();

    authLogger.warn!("debug-enabled");
    authLogger.debug!("token", { id_token: "secret" });

    expect(log.warn).toHaveBeenCalledOnce();
    expect(log.debug).not.toHaveBeenCalled();
  });
});
