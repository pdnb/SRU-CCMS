import type { DefaultSession } from "next-auth";
import type { DataScope } from "@/generated/prisma/enums";
import type { UserAccess } from "@/modules/identity/access";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      username: string | null;
      displayName: string;
      roles: string[];
      permissions: string[];
      scope: DataScope;
      sessionVersion: number;
      mustChangePassword: boolean;
    } & DefaultSession["user"];
  }

  interface User {
    /** Authorization snapshot attached by credentials/Google sign-in. */
    sruAccess?: UserAccess;
    username?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    username?: string | null;
    displayName?: string;
    roles?: string[];
    permissions?: string[];
    scope?: DataScope;
    sessionVersion?: number;
    mustChangePassword?: boolean;
  }
}
