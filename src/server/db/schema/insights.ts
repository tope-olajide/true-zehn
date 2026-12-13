import { date, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { projects } from "./activity";
import { teams, workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

/**
 * Experiment markers (FR-104): "we started async standups on Oct 1", drawn on Insights charts with
 * a caveat that a marker shows timing, not cause. Team markers are seen by that team; workspace
 * markers by everyone.
 */
export const experimentMarkers = pgTable(
  "experiment_markers",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
    title: text().notNull(),
    note: text(),
    onDate: date("on_date").notNull(),
    createdByMemberId: uuid("created_by_member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("experiment_markers_ws_idx").on(t.workspaceId, t.onDate)],
);

/** A person's saved Insights filters (FR-104 custom views). Private to them; stored as a query string. */
export const savedInsightViews = pgTable(
  "saved_insight_views",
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
  (t) => [index("saved_insight_views_member_idx").on(t.memberId)],
);

/**
 * Custom metrics (FR-064): a named count of Activity records matching whitelisted filters
 * (category, source, project, people or agents). No free-form queries. Private metrics are seen
 * only by their creator; workspace metrics by everyone, each counted from the reader's own view.
 */
export const customMetrics = pgTable(
  "custom_metrics",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    createdByMemberId: uuid("created_by_member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    name: text().notNull(),
    kind: text(),
    source: text(),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    actorType: text("actor_type").$type<"any" | "human" | "agent">().notNull().default("any"),
    visibility: text().$type<"private" | "workspace">().notNull().default("private"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("custom_metrics_ws_idx").on(t.workspaceId)],
);
