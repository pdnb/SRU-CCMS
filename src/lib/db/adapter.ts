/**
 * The one way to build the PostgreSQL driver adapter (app and seed script).
 *
 * `@prisma/adapter-pg` sends timestamps without an offset and assumes replies
 * are in UTC. On a server whose default time zone is not UTC every
 * `timestamptz` would be stored shifted, so each session is pinned to UTC.
 */
import { PrismaPg } from "@prisma/adapter-pg";

export function createPgAdapter(connectionString: string): PrismaPg {
  return new PrismaPg({ connectionString, options: "-c TimeZone=UTC" });
}
