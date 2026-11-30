/** Next.js server instrumentation. */
import type { Instrumentation } from "next";

/** Runs once when the server starts, before it answers any request. */
export async function register(): Promise<void> {
  // Written as a positive test so the edge bundle drops the import.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { enforcePreflight } = await import("@/lib/deploy/preflight");
    enforcePreflight("web");
  }
}

/**
 * Errors no handler caught (render, Route Handler, Server Action, proxy) go to
 * the structured log. Only the path is kept: query strings can carry one-time
 * tokens and headers carry session cookies.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  // The logger needs Node APIs, which the edge runtime does not have.
  if (process.env.NEXT_RUNTIME === "edge") return;
  const { logger } = await import("@/lib/logger");

  logger.error(
    {
      err: error,
      method: request.method,
      path: request.path.split("?")[0],
      route: context.routePath,
      routeType: context.routeType,
    },
    "Unhandled request error",
  );
};
