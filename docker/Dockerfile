# syntax=docker/dockerfile:1.7

# ---------------------------------------------------------------------------
# SRU-CCMS — multi-stage image
#   dev      : local development with hot reload
#   builder  : prisma generate + next build (standalone)
#   migrate  : one-shot `prisma migrate deploy` runner (local development)
#   release  : production release job: preflight, migrate, seed, database grants
#   worker   : background jobs (BullMQ), non-root
#   backup   : scheduled backups and restore checks, non-root
#   runner   : minimal production web runtime (non-root)
# ---------------------------------------------------------------------------

FROM node:24-alpine AS base
RUN apk add --no-cache libc6-compat openssl
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS dev
ENV NODE_ENV=development
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
EXPOSE 3000
CMD ["pnpm", "dev", "--hostname", "0.0.0.0"]

FROM base AS builder
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
# Next.js evaluates server modules while collecting page data. These build-time
# placeholders satisfy env validation; real values are injected at runtime.
ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
ENV REDIS_URL=redis://127.0.0.1:6379
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

FROM base AS migrate
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json pnpm-lock.yaml tsconfig.json prisma.config.ts ./
COPY prisma ./prisma
CMD ["pnpm", "prisma", "migrate", "deploy"]

# Runs once per deployment, before the web application and the worker start.
# It calls the CLIs through node so that it needs neither pnpm nor root.
FROM base AS release
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json prisma.config.ts ./
COPY prisma ./prisma
COPY --from=builder /app/src ./src
USER nextjs
CMD ["node", "--import", "tsx", "src/ops/release.ts"]

# Same PostgreSQL major version as the server, for pg_dump and pg_restore.
FROM postgres:18-alpine AS backup
RUN apk add --no-cache rclone age tzdata \
  && addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs \
  && mkdir -p /backups /app/storage \
  && chown 1001:1001 /backups /app/storage
COPY docker/backup /opt/backup
# A checkout on Windows must not leave CR characters in the scripts.
RUN sed -i 's/\r$//' /opt/backup/*.sh && chmod 755 /opt/backup/*.sh
ENV TZ=Asia/Bangkok
ENV HOME=/tmp
# uid 1001 matches the web image, whose attachment files are owner-readable only.
USER 1001:1001
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=60s --timeout=10s --start-period=60s --retries=3 \
  CMD test -n "$(find /tmp/scheduler.alive -mmin -180)"
ENTRYPOINT []
CMD ["/opt/backup/scheduler.sh"]

FROM base AS prod-deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod

# The worker runs the TypeScript sources with the same services as the web app.
# `--conditions=react-server` makes the `server-only` guard resolve to a no-op.
FROM base AS worker
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 nodejs   && adduser --system --uid 1001 nextjs
COPY --from=prod-deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY --from=builder /app/src ./src
USER nextjs
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3   CMD ["node", "--conditions=react-server", "--import", "tsx", "src/worker/healthcheck.ts"]
# Node is PID 1 so it receives SIGTERM and can finish running jobs.
CMD ["node", "--conditions=react-server", "--import", "tsx", "src/worker/main.ts"]

# Last stage on purpose: a build without --target produces the web image.
FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

# Mount a persistent volume here when STORAGE_DRIVER=local.
RUN mkdir -p /app/storage && chown nextjs:nodejs /app/storage

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
