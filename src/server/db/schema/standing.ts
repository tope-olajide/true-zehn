import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { AskCitation, SourceType } from "./ask";
import { workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export type StandingScope = { teamId: string | null; projectId: string | null; types: SourceType[] };
export type OneOnOne = { weekday: number; time: string; leadMinutes: number };
export type AnswerDiff = { first: boolean; added: string[]; removed: number };

/**
 * Standing Questions (FR-098): a question asked on a schedule (or before a weekly 1:1), answered
 * for each subscriber from what that subscriber can see at delivery time.
 */
export const standingQuestions = pgTable(
  "standing_questions",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    ownerMemberId: uuid("owner_member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    question: text().notNull(),
    presetId: text("preset_id"),
    scope: jsonb().$type<StandingScope>().notNull(),
    visibility: text().$type<"private" | "team" | "workspace">().notNull().default("private"),
    kind: text().$type<"schedule" | "before_1on1">().notNull().default("schedule"),
    time: text().notNull(),
    days: jsonb().$type<number[]>().notNull(),
    timeZone: text("time_zone").notNull(),
    oneOnOne: jsonb("one_on_one").$type<OneOnOne>(),
    inBrief: boolean("in_brief").notNull().default(true),
    enabled: integer().notNull().default(1),
    version: integer().notNull().default(1),
    nextRunAt: ts("next_run_at"),
    lastRunAt: ts("last_run_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("standing_questions_ws_idx").on(t.workspaceId), index("standing_questions_next_idx").on(t.nextRunAt)],
);

export const standingSubscribers = pgTable(
  "standing_subscribers",
  {
    questionId: uuid("question_id")
      .notNull()
      .references(() => standingQuestions.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.questionId, t.memberId] }), index("standing_subscribers_member_idx").on(t.memberId)],
);

/** One row per question and slot, so a retried event never delivers twice. */
export const standingRuns = pgTable(
  "standing_runs",
  {
    id: uuid().primaryKey().defaultRandom(),
    questionId: uuid("question_id")
      .notNull()
      .references(() => standingQuestions.id, { onDelete: "cascade" }),
    slotAt: ts("slot_at").notNull(),
    version: integer().notNull(),
    status: text().$type<"running" | "sent" | "skipped" | "error">().notNull().default("running"),
    detail: text(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("standing_runs_slot_uq").on(t.questionId, t.slotAt)],
);

/** Stored deliveries, one per subscriber per run, with the diff against their previous answer. */
export const standingAnswers = pgTable(
  "standing_answers",
  {
    id: uuid().primaryKey().defaultRandom(),
    questionId: uuid("question_id")
      .notNull()
      .references(() => standingQuestions.id, { onDelete: "cascade" }),
    runId: uuid("run_id").references(() => standingRuns.id, { onDelete: "set null" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    text: text().notNull(),
    citations: jsonb().$type<AskCitation[]>().notNull().default([]),
    sourceKeys: jsonb("source_keys").$type<string[]>().notNull().default([]),
    diff: jsonb().$type<AnswerDiff>().notNull(),
    status: text().$type<"answered" | "insufficient" | "unverified" | "sources">().notNull(),
    model: text(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("standing_answers_member_idx").on(t.questionId, t.memberId, t.createdAt.desc())],
);
