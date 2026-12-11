import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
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
    status: text().notNull().default("active"), // active | disabled
    joinedAt: ts("joined_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("workspace_members_ws_user_uq").on(t.workspaceId, t.userId),
    index("workspace_members_user_idx").on(t.userId),
  ],
);

/** Single-row instance configuration (owner-editable limits). */
export const instanceSettings = pgTable("instance_settings", {
  id: integer().primaryKey().default(1),
  claimedAt: ts("claimed_at"),
  ownerUserId: text("owner_user_id").references(() => user.id, { onDelete: "set null" }),
  limits: jsonb()
    .$type<{ dailySignups: number; totalSignups: number; aiActionsPerUserPerDay: number; monthlyAiCredits: number }>()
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
