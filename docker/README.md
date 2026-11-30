# Docker (Local Development)

## Services

| Service | Image | Host port | Purpose |
|---|---|---|---|
| `db` | `postgres:18-alpine` | 5433 | PostgreSQL for local development |
| `redis` | `redis:8-alpine` | 6380 | Redis (health checks, rate limits, BullMQ) |
| `mailpit` | `axllent/mailpit` | 8025, 1025 (localhost only) | Local SMTP sink with a web inbox |
| `worker` | built from `docker/Dockerfile` (`worker` target) | — | Background jobs; profile `tools`, needs `AUTH_SECRET` in the shell |
| `app` | built from `docker/Dockerfile` (`dev` target) | 3000 | Next.js dev server with hot reload |
| `migrate` | built from `docker/Dockerfile` (`migrate` target) | — | One-shot `prisma migrate deploy` |

## First run

```bash
# from the repository root
docker compose -f docker/docker-compose.yml up -d --build
docker compose -f docker/docker-compose.yml run --rm migrate
```

The app is available at http://localhost:3000 and the health endpoint at
http://localhost:3000/api/health.

## Useful commands

```bash
pnpm docker:config          # validate compose file
pnpm docker:up              # start db + redis + app
pnpm docker:down            # stop containers (volumes are kept)
docker compose -f docker/docker-compose.yml down -v   # remove volumes (destructive)
```

## Notes

- Host ports 5433/6380 are used so the stack does not conflict with a locally
  installed PostgreSQL (5432) or Redis (6379).
- The `app` container overrides `DATABASE_URL`/`REDIS_URL` to use Docker
  service names; `.env` is intentionally not used inside the containers.
- Do not run `docker compose down -v` unless you intend to delete the local
  database.
