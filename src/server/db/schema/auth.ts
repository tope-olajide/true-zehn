import { boolean, index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Better Auth core tables (user, session, account, verification) plus the username plugin and
// TrueZehn fields. Property names match Better Auth's field names; columns are snake_case.
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const user = pgTable("user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  // username plugin
  username: text().unique(),
  displayUsername: text("display_username"),
  // TrueZehn
  emailIsPlaceholder: boolean("email_is_placeholder").notNull().default(false),
  instanceRole: text("instance_role").notNull().default("user"), // user | owner
  memberType: text("member_type").notNull().default("human"), // human | agent
  isDemoPersona: boolean("is_demo_persona").notNull().default(false),
  isJudge: boolean("is_judge").notNull().default(false),
  disabledAt: ts("disabled_at"),
  // two-factor plugin (Task 34)
  twoFactorEnabled: boolean("two_factor_enabled").default(false),
  // AI model picked in Settings → AI model (null = the instance default)
  aiModel: text("ai_model"),
});

/** TOTP secret and backup codes (Better Auth two-factor plugin stores them encrypted). */
export const twoFactor = pgTable(
  "two_factor",
  {
    id: text().primaryKey(),
    secret: text().notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: boolean().default(true),
    failedVerificationCount: integer("failed_verification_count").default(0),
    lockedUntil: ts("locked_until"),
  },
  (t) => [index("two_factor_user_idx").on(t.userId), index("two_factor_secret_idx").on(t.secret)],
);

export const session = pgTable(
  "session",
  {
    id: text().primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text().notNull().unique(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text().primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text(),
    password: text(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/** Failed sign-in counter per normalized identifier (lockout). */
export const loginAttempts = pgTable("login_attempts", {
  identifier: text().primaryKey(),
  failures: integer().notNull().default(0),
  lockedUntil: ts("locked_until"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
