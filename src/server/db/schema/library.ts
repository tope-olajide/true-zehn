import { boolean, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { projects } from "./activity";
import { teams, workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const learningTypes = ["article", "book", "pdf", "paper", "newsletter", "video", "course", "podcast", "documentation", "note"] as const;
export type LearningType = (typeof learningTypes)[number];
export const learningStatuses = ["inbox", "reading", "completed"] as const;
export type LearningStatus = (typeof learningStatuses)[number];
export type KeyIdea = { idea: string; quote: string | null };

/**
 * Learning Library items (FR-032 to FR-039, FR-072). Private by default: only the owner sees a
 * private item, and private items never appear in team views or team AI contexts.
 */
export const learningItems = pgTable(
  "learning_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    ownerMemberId: uuid("owner_member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    type: text().$type<LearningType>().notNull().default("article"),
    title: text().notNull(),
    url: text(),
    author: text(),
    siteName: text("site_name"),
    topics: jsonb().$type<string[]>().notNull().default([]),
    visibility: text().$type<"private" | "team" | "workspace">().notNull().default("private"),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    status: text().$type<LearningStatus>().notNull().default("inbox"),
    notes: text(), // the item itself for quick notes; personal notes otherwise
    content: text(), // extracted readable text (articles, PDFs)
    excerpt: text(),
    wordCount: integer("word_count"),
    pdfKey: text("pdf_key"), // Netlify Blobs key for uploaded PDFs
    summary: text(),
    keyIdeas: jsonb("key_ideas").$type<KeyIdea[]>(),
    summarySource: text("summary_source").$type<"ai" | "rules" | "edited">(),
    summaryModel: text("summary_model"),
    summaryAt: ts("summary_at"),
    summaryHash: text("summary_hash"),
    fetchError: text("fetch_error"),
    savedAt: ts("saved_at").notNull().defaultNow(),
    startedAt: ts("started_at"),
    completedAt: ts("completed_at"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("learning_items_owner_idx").on(t.ownerMemberId, t.status), index("learning_items_ws_idx").on(t.workspaceId, t.visibility, t.savedAt.desc()), index("learning_items_completed_idx").on(t.ownerMemberId, t.completedAt)],
);

export const learningHighlights = pgTable(
  "learning_highlights",
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => learningItems.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    quote: text().notNull(),
    note: text(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("learning_highlights_item_idx").on(t.itemId), index("learning_highlights_member_idx").on(t.memberId, t.createdAt.desc())],
);

/** Reflections are private unless their author shares them with whoever can see the item. */
export const learningReflections = pgTable(
  "learning_reflections",
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => learningItems.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    body: text().notNull(),
    shared: boolean().notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("learning_reflections_item_idx").on(t.itemId)],
);

/** A person's reading goal (FR-039). Streaks are optional and off unless turned on. */
export const learningGoals = pgTable("learning_goals", {
  memberId: uuid("member_id")
    .primaryKey()
    .references(() => workspaceMembers.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  period: text().$type<"week" | "month">().notNull().default("week"),
  target: integer().notNull().default(1),
  streaks: boolean().notNull().default(false),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
