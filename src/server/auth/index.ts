import "server-only";
import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import * as schema from "@/server/db/schema";
import { BUILD_SITE_URL } from "@/server/platform/build-context.generated";
import {
  LOCK_MINUTES,
  normalizeUsername,
  nextLockState,
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_MAX,
  USERNAME_MIN,
  usernameProblem,
} from "./rules";

const SIGN_IN_PATHS = new Set(["/sign-in/username", "/sign-in/email"]);

function siteUrl(): string {
  return process.env.BETTER_AUTH_URL || BUILD_SITE_URL || process.env.URL || "http://localhost:8888";
}

function identifierFrom(body: unknown): string | null {
  const b = body as { username?: string; email?: string } | undefined;
  const raw = b?.username ?? b?.email;
  return raw ? normalizeUsername(raw) : null;
}

function createAuth() {
  const db = getDb();
  return betterAuth({
    appName: "TrueZehn",
    baseURL: siteUrl(),
    trustedOrigins: [siteUrl(), "http://localhost:8888", "http://localhost:3000", "http://localhost:3100"],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      // Email verification and email reset switch on only when email is configured (Task 16).
      requireEmailVerification: false,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // refresh once a day
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    user: {
      additionalFields: {
        // Server-controlled: never accepted from client input.
        emailIsPlaceholder: { type: "boolean", defaultValue: false, input: false },
        instanceRole: { type: "string", defaultValue: "user", input: false },
        memberType: { type: "string", defaultValue: "human", input: false },
        isDemoPersona: { type: "boolean", defaultValue: false, input: false },
        isJudge: { type: "boolean", defaultValue: false, input: false },
        disabledAt: { type: "date", required: false, input: false },
      },
    },
    // Disabled for HTTP only (Better Auth checks this in its HTTP router; direct server calls are unaffected):
    // - /sign-up/email: registration must go through registerAction (honeypot, caps, low-power mode).
    // - /update-user: profile edits go through updateProfileAction; usernames are immutable.
    // - /is-username-available: avoids username enumeration; availability is reported on submit.
    disabledPaths: ["/sign-up/email", "/update-user", "/is-username-available"],
    advanced: {
      useSecureCookies: siteUrl().startsWith("https://"),
      cookiePrefix: "truezehn",
    },
    databaseHooks: {
      session: {
        create: {
          // Disabled accounts, demo personas, and agents can never hold a web session.
          before: async (session) => {
            const [u] = await db
              .select({
                disabledAt: schema.user.disabledAt,
                isDemoPersona: schema.user.isDemoPersona,
                memberType: schema.user.memberType,
              })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId))
              .limit(1);
            if (!u || u.disabledAt || u.isDemoPersona || u.memberType !== "human") return false;
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (SIGN_IN_PATHS.has(ctx.path)) {
          const id = identifierFrom(ctx.body);
          if (!id) return;
          const [row] = await db
            .select({ lockedUntil: schema.loginAttempts.lockedUntil })
            .from(schema.loginAttempts)
            .where(eq(schema.loginAttempts.identifier, id))
            .limit(1);
          if (row?.lockedUntil && row.lockedUntil.getTime() > Date.now()) {
            throw new APIError("TOO_MANY_REQUESTS", {
              message: `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes, or ask the owner for a reset link.`,
            });
          }
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (!SIGN_IN_PATHS.has(ctx.path)) return;
        const id = identifierFrom(ctx.body);
        if (!id) return;
        if (ctx.context.newSession) {
          await db.delete(schema.loginAttempts).where(eq(schema.loginAttempts.identifier, id));
          return;
        }
        const returned = ctx.context.returned;
        const failed = returned instanceof APIError && returned.statusCode === 401;
        if (!failed) return;
        const [row] = await db
          .select({ failures: schema.loginAttempts.failures })
          .from(schema.loginAttempts)
          .where(eq(schema.loginAttempts.identifier, id))
          .limit(1);
        const next = nextLockState(row?.failures ?? 0, new Date());
        await db
          .insert(schema.loginAttempts)
          .values({ identifier: id, failures: next.failures, lockedUntil: next.lockedUntil, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: schema.loginAttempts.identifier,
            set: { failures: next.failures, lockedUntil: next.lockedUntil, updatedAt: new Date() },
          });
      }),
    },
    plugins: [
      username({
        minUsernameLength: USERNAME_MIN,
        maxUsernameLength: USERNAME_MAX,
        // Reserved names are rejected in the registration action; the owner may create them (e.g. judge).
        usernameValidator: (name) => usernameProblem(normalizeUsername(name), { allowReserved: true }) === null,
      }),
      nextCookies(), // must stay last
    ],
  });
}

let _auth: ReturnType<typeof createAuth> | undefined;

/** Created lazily so importing auth code never connects to the database. */
export function getAuth() {
  return (_auth ??= createAuth());
}

export type Session = ReturnType<typeof createAuth>["$Infer"]["Session"];
