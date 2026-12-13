import { boolean, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, real, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { teams, workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const goalTypes = ["objective", "key_result", "goal"] as const;
export type GoalType = (typeof goalTypes)[number];
export const goalStatuses = ["not_started", "on_track", "at_risk", "off_track", "done"] as const;
export type GoalStatus = (typeof goalStatuses)[number];
export const goalCadences = ["none", "weekly", "biweekly", "monthly"] as const;
export type GoalCadence = (typeof goalCadences)[number];
export type GoalVisibility = "private" | "team" | "workspace";
export type ProgressMode = "manual" | "metric" | "rollup";

/**
 * Goals and OKRs (FR-041, FR-042, FR-045, FR-097). Objectives nest key results up to 3 levels
 * (depth 0 to 2). Progress is stored as 0..100 and recomputed on every change: metric goals from
 * start/current/target, roll-ups from their children, manual from the latest update.
 */
export const goals = pgTable(
  "goals",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    depth: integer().notNull().default(0),
    type: text().$type<GoalType>().notNull().default("goal"),
    title: text().notNull(),
    description: text(),
    ownerMemberId: uuid("owner_member_id").notNull(),
    teamId: uuid("team_id"),
    visibility: text().$type<GoalVisibility>().notNull().default("team"),
    status: text().$type<GoalStatus>().notNull().default("not_started"),
    progressMode: text("progress_mode").$type<ProgressMode>().notNull().default("manual"),
    startValue: real("start_value"),
    targetValue: real("target_value"),
    currentValue: real("current_value"),
    unit: text(),
    progress: real().notNull().default(0),
    confidence: integer(), // 1..10, owner's latest
    startDate: date("start_date"),
    dueDate: date("due_date"),
    cadence: text().$type<GoalCadence>().notNull().default("weekly"),
    nextUpdateDue: date("next_update_due"),
    lastUpdateAt: ts("last_update_at"),
    archivedAt: ts("archived_at"),
    createdByMemberId: uuid("created_by_member_id"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("goals_id_ws_uq").on(t.id, t.workspaceId),
    index("goals_ws_idx").on(t.workspaceId, t.archivedAt),
    index("goals_parent_idx").on(t.parentId),
    index("goals_owner_idx").on(t.ownerMemberId),
    index("goals_due_update_idx").on(t.nextUpdateDue),
    foreignKey({ columns: [t.parentId, t.workspaceId], foreignColumns: [t.id, t.workspaceId], name: "goals_parent_ws_fk" }).onDelete("cascade"),
    foreignKey({ columns: [t.ownerMemberId, t.workspaceId], foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId], name: "goals_owner_ws_fk" }).onDelete("cascade"),
    foreignKey({ columns: [t.teamId], foreignColumns: [teams.id], name: "goals_team_fk" }).onDelete("set null"),
    foreignKey({ columns: [t.createdByMemberId], foreignColumns: [workspaceMembers.id], name: "goals_creator_fk" }).onDelete("set null"),
  ],
);

/** Contributors may post updates; followers receive them (FR-097 distribution). */
export const goalPeople = pgTable(
  "goal_people",
  {
    goalId: uuid("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    role: text().$type<"contributor" | "follower">().notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.goalId, t.memberId] }), index("goal_people_member_idx").on(t.memberId)],
);

/** Teams with a stake in a goal: they can see it and receive its updates. */
export const goalStakeholderTeams = pgTable(
  "goal_stakeholder_teams",
  {
    goalId: uuid("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.goalId, t.teamId] }), index("goal_stakeholder_team_idx").on(t.teamId)],
);

export const goalMilestones = pgTable(
  "goal_milestones",
  {
    id: uuid().primaryKey().defaultRandom(),
    goalId: uuid("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    title: text().notNull(),
    dueOn: date("due_on"),
    doneAt: ts("done_at"),
    position: integer().notNull().default(0),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("goal_milestones_goal_idx").on(t.goalId, t.position)],
);

/**
 * Updates are the goal's journal (FR-044): each one records status, progress and confidence at
 * that moment, so the history chart and confidence trail never change after the fact.
 */
export const goalUpdates = pgTable(
  "goal_updates",
  {
    id: uuid().primaryKey().defaultRandom(),
    goalId: uuid("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    authorMemberId: uuid("author_member_id").references(() => workspaceMembers.id, { onDelete: "set null" }),
    body: text().notNull(),
    status: text().$type<GoalStatus>().notNull(),
    progress: real().notNull(),
    currentValue: real("current_value"),
    confidence: integer(),
    aiDrafted: boolean("ai_drafted").notNull().default(false),
    publishedAt: ts("published_at").notNull().defaultNow(),
  },
  (t) => [index("goal_updates_goal_idx").on(t.goalId, t.publishedAt.desc())],
);

export type StoryParagraph = { text: string; evidence: { type: "update" | "activity" | "milestone"; id: string }[] };

/**
 * The evidence-backed Goal Journal story (FR-046). One saved story per goal; the input hash means
 * an unchanged journal never calls the AI again. Built only from records everyone who can see the
 * goal may see.
 */
export const goalJournalStories = pgTable("goal_journal_stories", {
  goalId: uuid("goal_id")
    .primaryKey()
    .references(() => goals.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  headline: text().notNull(),
  paragraphs: jsonb().$type<StoryParagraph[]>().notNull(),
  model: text().notNull(),
  inputHash: text("input_hash").notNull(),
  generatedAt: ts("generated_at").notNull().defaultNow(),
});
