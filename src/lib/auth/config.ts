import "server-only";
import type { NextAuthConfig, User } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { getRequestMeta } from "@/lib/http/request";
import { logger } from "@/lib/logger";
import { env } from "@/lib/validation/env";
import {
  normalizeGoogleProfile,
  type GoogleProfileLike,
  type UserAccess,
} from "@/modules/identity/access";
import {
  authenticateCredentials,
  resolveGoogleLogin,
  type AuthRequestMeta,
} from "@/modules/identity/auth-service";
import { loginCredentialsSchema } from "@/modules/identity/schemas";
import { loadUserAccess } from "@/modules/identity/user-access-service";

const secureCookies = env.NODE_ENV === "production";
export const SESSION_COOKIE_NAME = secureCookies
  ? "__Secure-authjs.session-token"
  : "authjs.session-token";

function metaFromRequest(request: Request | undefined, fallback: AuthRequestMeta): AuthRequestMeta {
  if (!request) return fallback;

  const forwarded = request.headers.get("x-forwarded-for");
  const ipAddress = forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip");
  const userAgent = request.headers.get("user-agent");

  return {
    ipAddress: ipAddress || fallback.ipAddress,
    userAgent: userAgent || fallback.userAgent,
  };
}

function applyAccessToUser(user: User, access: UserAccess): void {
  user.id = access.id;
  user.name = access.displayName;
  user.email = access.email;
  user.sruAccess = access;
}

function applyAccessToToken(token: Record<string, unknown>, access: UserAccess): void {
  token.sub = access.id;
  token.username = access.username;
  token.email = access.email;
  token.displayName = access.displayName;
  token.roles = access.roles.map((role) => role.code);
  token.permissions = access.permissions;
  token.scope = access.scope;
  token.sessionVersion = access.sessionVersion;
  token.mustChangePassword = access.mustChangePassword;
}

const googleConfigured = Boolean(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET);

export const authConfig = {
  secret: env.AUTH_SECRET,
  trustHost: true,
  useSecureCookies: secureCookies,
  session: {
    strategy: "jwt",
    maxAge: 8 * 60 * 60,
    updateAge: 15 * 60,
  },
  jwt: {
    maxAge: 8 * 60 * 60,
  },
  cookies: {
    sessionToken: {
      name: SESSION_COOKIE_NAME,
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: secureCookies,
      },
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  providers: [
    Credentials({
      id: "credentials",
      name: "ชื่อผู้ใช้และรหัสผ่าน",
      credentials: {
        username: { label: "ชื่อผู้ใช้หรืออีเมล", type: "text" },
        password: { label: "รหัสผ่าน", type: "password" },
      },
      async authorize(credentials, request) {
        const parsed = loginCredentialsSchema.safeParse(credentials);

        if (!parsed.success) {
          return null;
        }

        const fallbackMeta = await getRequestMeta();

        try {
          const access = await authenticateCredentials({
            identifier: parsed.data.username,
            password: parsed.data.password,
            ...metaFromRequest(request, fallbackMeta),
          });

          const user: User = {
            id: access.id,
            name: access.displayName,
            email: access.email,
          };
          applyAccessToUser(user, access);
          return user;
        } catch (error) {
          // Detailed reasons are recorded in login history; the login UI only
          // sees a generic CredentialsSignin error.
          logger.info(
            { reason: error instanceof Error ? error.name : "unknown" },
            "Credentials login rejected",
          );
          return null;
        }
      },
    }),
    ...(googleConfigured
      ? [
          Google({
            clientId: env.AUTH_GOOGLE_ID,
            clientSecret: env.AUTH_GOOGLE_SECRET,
            // Linking is implemented explicitly in resolveGoogleLogin; Auth.js
            // must never link by email on its own.
            allowDangerousEmailAccountLinking: false,
          }),
        ]
      : []),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== "google") {
        return true;
      }

      const googleProfile = normalizeGoogleProfile((profile ?? {}) as GoogleProfileLike);
      const fallbackMeta = await getRequestMeta();
      const result = await resolveGoogleLogin(googleProfile, fallbackMeta);

      if (!result.ok) {
        return false;
      }

      applyAccessToUser(user, result.access);
      return true;
    },

    async jwt({ token, user, account, trigger }) {
      if (user?.sruAccess) {
        applyAccessToToken(token, user.sruAccess);
      } else if (account?.provider === "google") {
        // Google sign-in always populates sruAccess in the signIn callback. If
        // it is missing, refuse to mint a session rather than guessing identity.
        return null;
      }

      if (trigger === "update" && token.sub) {
        const access = await loadUserAccess(token.sub);

        if (!access || access.status !== "ACTIVE") {
          return null;
        }

        applyAccessToToken(token, access);
      }

      return token;
    },

    async session({ session, token }) {
      if (!token.sub) {
        return session;
      }

      session.user.id = token.sub;
      session.user.username = (token.username as string | null | undefined) ?? null;
      session.user.displayName =
        (token.displayName as string | undefined) ?? session.user.name ?? "";
      session.user.roles = (token.roles as string[] | undefined) ?? [];
      session.user.permissions = (token.permissions as string[] | undefined) ?? [];
      session.user.scope = (token.scope as typeof session.user.scope) ?? "SELF";
      session.user.sessionVersion = (token.sessionVersion as number | undefined) ?? 0;
      session.user.mustChangePassword = Boolean(token.mustChangePassword);
      session.user.name = session.user.displayName;
      const email = token.email as string | null | undefined;
      if (typeof email === "string") {
        session.user.email = email;
      }

      return session;
    },

    redirect({ url, baseUrl }) {
      if (url.startsWith("/") && !url.startsWith("//")) {
        return `${baseUrl}${url}`;
      }

      try {
        if (new URL(url).origin === baseUrl) {
          return url;
        }
      } catch {
        // Fall through to the safe default.
      }

      return `${baseUrl}/dashboard`;
    },
  },
} satisfies NextAuthConfig;
