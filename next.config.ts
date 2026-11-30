import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";

/**
 * Security headers that are static for every response.
 *
 * Content-Security-Policy is intentionally NOT set here: `src/proxy.ts` emits a
 * per-request nonce-based policy in production (and a development-friendly
 * policy locally). Keeping a single source avoids two conflicting CSP headers.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

if (isProduction) {
  securityHeaders.push({
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  });
}

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ["pino", "ioredis", "pg", "argon2", "pdfkit"],
  // PDF export reads the Thai fonts at run time, which tracing cannot see.
  outputFileTracingIncludes: {
    "/api/reports/[key]/export": ["./assets/fonts/**"],
  },
  experimental: {
    // Above MAX_UPLOAD_BYTES: the proxy truncates larger bodies without an error.
    proxyClientMaxBodySize: "11mb",
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
