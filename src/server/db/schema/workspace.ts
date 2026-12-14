import { sql } from "drizzle-orm";
import { boolean, foreignKey, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const workspaces = pgTable("workspaces", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  slug: text().notNull().unique(),
  timezone: text().notNull().default("UTC"),
  weekStart: integer("week_start").notNull().default(1), // 0 = Sunday, 1 = Monday
  dateFormat: text("date_format").notNull().default("medium"),
  isTemplate: boolean("is_template").notNull().default(false),
  isDemo: boolean("is_demo").notNull().default(false),
  onboardingCompletedAt: ts("onboarding_completed_at"),
  /** Data retention in days per record kind (FR-075); missing or 0 means keep forever. */
  retention: jsonb().$type<Partial<Record<"activity" | "checkins" | "notifications" | "ask" | "aiUsage" | "audit", number>>>().notNull().default({}),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const workspaceRoles = ["owner", "admin", "team_lead", "member", "read_only"] as const;
export type WorkspaceRole = (typeof workspaceRoles)[number];

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text().$type<WorkspaceRole>().notNull().default("member"),
    status: text().$type<"active" | "disabled">().notNull().default("active"),
    joinedAt: ts("joined_at").notNull().defaultNow(),
    // Profile (per workspace; FR-007, FR-101)
    title: text(),
    bio: text(),
    avatarKey: text("avatar_key"),
    timezone: text(), // null = workspace time zone
    locale: text(), // null = browser locale
    workingHours: jsonb("working_hours").$type<WorkingHours>(),
    jobRole: text("job_role"), // onboarding "Your role"; tailors defaults only
    managerMemberId: uuid("manager_member_id"),
    onboardedAt: ts("onboarded_at"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("workspace_members_ws_user_uq").on(t.workspaceId, t.userId),
    index("workspace_members_user_idx").on(t.userId),
    uniqueIndex("workspace_members_id_ws_uq").on(t.id, t.workspaceId),
    foreignKey({ columns: [t.managerMemberId], foreignColumns: [t.id], name: "workspace_members_manager_fk" }).onDelete("set null"),
  ],
);

export type WorkingHours = { start: string; end: string; days: number[] };

export const teamVisibilities = ["open", "private"] as const;
export type TeamVisibility = (typeof teamVisibilities)[number];

export const teams = pgTable(
  "teams",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    parentTeamId: uuid("parent_team_id"),
    name: text().notNull(),
    slug: text().notNull(),
    description: text(),
    visibility: text().$type<TeamVisibility>().notNull().default("open"),
    // Check-in schedule (FR-096): which weekdays the team checks in, and the local time it's due.
    checkinDays: jsonb("checkin_days").$type<number[]>().notNull().default(sql`'[1,2,3,4,5]'::jsonb`),
    checkinDueTime: text("checkin_due_time").notNull().default("10:00"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("teams_ws_slug_uq").on(t.workspaceId, t.slug),
    uniqueIndex("teams_id_ws_uq").on(t.id, t.workspaceId),
    index("teams_parent_idx").on(t.parentTeamId),
    foreignKey({ columns: [t.parentTeamId], foreignColumns: [t.id], name: "teams_parent_fk" }).onDelete("set null"),
  ],
);

export const teamMembers = pgTable(
  "team_members",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").notNull(),
    memberId: uuid("member_id").notNull(),
    role: text().$type<"lead" | "member">().notNull().default("member"),
    joinedAt: ts("joined_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("team_members_team_member_uq").on(t.teamId, t.memberId),
    index("team_members_member_idx").on(t.memberId),
    // Composite keys: a team and a member from different workspaces can never be linked.
    foreignKey({ columns: [t.teamId, t.workspaceId], foreignColumns: [teams.id, teams.workspaceId], name: "team_members_team_ws_fk" }).onDelete("cascade"),
    foreignKey({
      columns: [t.memberId, t.workspaceId],
      foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId],
      name: "team_members_member_ws_fk",
    }).onDelete("cascade"),
  ],
);

/** Invite links. Only a SHA-256 hash of the token is stored (FR-005). */
export const invites = pgTable(
  "invites",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    role: text().$type<WorkspaceRole>().notNull().default("member"),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    note: text(),
    maxUses: integer("max_uses").notNull().default(1),
    uses: integer().notNull().default(0),
    expiresAt: ts("expires_at").notNull(),
    revokedAt: ts("revoked_at"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("invites_ws_created_idx").on(t.workspaceId, t.createdAt.desc())],
);

/** One-time password reset links issued by the instance owner (FR-092). Only the token hash is stored. */
export const passwordResetLinks = pgTable(
  "password_reset_links",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("password_reset_links_user_idx").on(t.userId)],
);

/** Single-row instance configuration (owner-editable limits). */
export const instanceSettings = pgTable("instance_settings", {
  id: integer().primaryKey().default(1),
  claimedAt: ts("claimed_at"),
  ownerUserId: text("owner_user_id").references(() => user.id, { onDelete: "set null" }),
  limits: jsonb()
    .$type<{ dailySignups: number; totalSignups: number; aiActionsPerUserPerDay: number; monthlyAiCredits: number; aiDefaultModel?: string; aiMaxStars?: number }>()
    .notNull()
    .default(sql`'{"dailySignups":2,"totalSignups":15,"aiActionsPerUserPerDay":30,"monthlyAiCredits":60}'::jsonb`),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    action: text().notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    metadata: jsonb().$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("audit_logs_ws_created_idx").on(t.workspaceId, t.createdAt.desc())],
);
