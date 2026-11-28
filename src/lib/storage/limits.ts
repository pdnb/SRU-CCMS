/**
 * Upload ceiling. Must stay below `experimental.proxyClientMaxBodySize` in
 * next.config.ts, because the proxy silently truncates larger bodies.
 */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Room for multipart boundaries and the other form fields. */
export const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

export const MAX_ATTACHMENTS_PER_TASK = 30;
