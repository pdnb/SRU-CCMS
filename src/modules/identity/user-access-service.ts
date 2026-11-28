import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { buildUserAccess, type UserAccess } from "@/modules/identity/access";

/**
 * Single source of truth for loading a user's authorization snapshot.
 * Role permissions are joined in one query to avoid N+1 lookups.
 */
export const userAccessInclude = {
  profile: true,
  roles: {
    include: {
      role: {
        include: {
          permissions: {
            include: { permission: true },
          },
        },
      },
    },
  },
} satisfies Prisma.UserInclude;

export async function loadUserAccess(userId: string): Promise<UserAccess | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: userAccessInclude,
  });

  return user ? buildUserAccess(user) : null;
}

export async function loadUserAccessByEmail(email: string): Promise<UserAccess | null> {
  const user = await prisma.user.findUnique({
    where: { email },
    include: userAccessInclude,
  });

  return user ? buildUserAccess(user) : null;
}
