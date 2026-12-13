import { sql } from "drizzle-orm";
import { date, foreignKey, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { teams, workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const projects = pgTable(
  "projects",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    name: text().notNull(),
    slug: text().notNull(),
    description: text(),
    status: text().$type<"active" | "archived">().notNull().default("active"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("projects_ws_slug_uq").on(t.workspaceId, t.slug), uniqueIndex("projects_id_ws_uq").on(t.id, t.workspaceId)],
);

export const activityKinds = ["shipped", "progress", "decision", "blocker", "plan", "action"] as const;
export type ActivityKind = (typeof activityKinds)[number];
export const activityVisibilities = ["private", "team", "workspace"] as const;
export type ActivityVisibility = (typeof activityVisibilities)[number];

/**
 * One normalized event model for manual, integration, and agent activity (FR-024, FR-025).
 * `idempotency_key` is unique per workspace so retries and duplicate deliveries insert once (FR-026).
 */
export const activities = pgTable(
  "activities",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    actorMemberId: uuid("actor_member_id").notNull(),
    teamId: uuid("team_id"),
    projectId: uuid("project_id"),
    source: text().notNull().default("manual"), // manual | github | agent | ...
    externalId: text("external_id"),
    url: text(),
    kind: text().$type<ActivityKind>().notNull(),
    title: text().notNull(),
    body: text(),
    visibility: text().$type<ActivityVisibility>().notNull().default("team"),
    assigneeMemberId: uuid("assignee_member_id"), // blocker: who it waits on; action: who owns it
    dueOn: date("due_on"),
    resolvedAt: ts("resolved_at"),
    occurredAt: ts("occurred_at").notNull().defaultNow(),
    idempotencyKey: text("idempotency_key").notNull(),
    metadata: jsonb().$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("activities_ws_idem_uq").on(t.workspaceId, t.idempotencyKey),
    uniqueIndex("activities_id_ws_uq").on(t.id, t.workspaceId),
    index("activities_ws_occurred_idx").on(t.workspaceId, t.occurredAt.desc()),
    index("activities_assignee_idx").on(t.assigneeMemberId),
    foreignKey({ columns: [t.actorMemberId, t.workspaceId], foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId], name: "activities_actor_ws_fk" }).onDelete("cascade"),
    foreignKey({ columns: [t.teamId], foreignColumns: [teams.id], name: "activities_team_fk" }).onDelete("set null"),
    foreignKey({ columns: [t.projectId], foreignColumns: [projects.id], name: "activities_project_fk" }).onDelete("set null"),
    foreignKey({ columns: [t.assigneeMemberId], foreignColumns: [workspaceMembers.id], name: "activities_assignee_fk" }).onDelete("set null"),
  ],
);

/** Typed link between any two records (FR-025 evidence; later tasks add goals, library, memory). */
export const recordLinks = pgTable(
  "record_links",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    fromType: text("from_type").notNull(),
    fromId: uuid("from_id").notNull(),
    toType: text("to_type").notNull(),
    toId: uuid("to_id").notNull(),
    linkType: text("link_type").notNull(), // follows_up | relates_to | ...
    suggestedBy: text("suggested_by"), // null = person; "ai" | "rules" = suggestion; "dismissed" = turned down
    reason: text(), // why it was suggested (shown to the person confirming)
    confirmedAt: ts("confirmed_at"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("record_links_uq").on(t.workspaceId, t.fromType, t.fromId, t.toType, t.toId, t.linkType),
    index("record_links_to_idx").on(t.workspaceId, t.toType, t.toId),
  ],
);

/** "Your focus" list on the Morning Brief. */
export const focusItems = pgTable(
  "focus_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull(),
    text: text().notNull(),
    position: integer().notNull().default(0),
    doneAt: ts("done_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("focus_items_member_idx").on(t.memberId, t.position),
    foreignKey({ columns: [t.memberId, t.workspaceId], foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId], name: "focus_items_member_ws_fk" }).onDelete("cascade"),
  ],
);

/** A person's own "reviewed" or "dismissed" marks on brief items. */
export const briefItemStates = pgTable(
  "brief_item_states",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    activityId: uuid("activity_id")
      .notNull()
      .references(() => activities.id, { onDelete: "cascade" }),
    state: text().$type<"reviewed" | "dismissed">().notNull(),
    reason: text(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("brief_item_states_pk").on(t.memberId, t.activityId)],
);

/** A person's saved Activity filters (FR-027). Filters are stored in their query-string form. */
export const savedViews = pgTable(
  "saved_views",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    name: text().notNull(),
    query: text().notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("saved_views_member_idx").on(t.memberId)],
);
