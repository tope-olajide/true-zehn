import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const periodKinds = ["day", "week", "month", "quarter", "year", "ytd", "custom"] as const;
export type PeriodKind = (typeof periodKinds)[number];
export type RecapSubject = { type: "person" | "team" | "project" | "workspace"; id: string | null; name: string };
export type RecapPeriod = { kind: PeriodKind; from: string; to: string };
export type EvidenceRef = { type: "activity" | "checkin" | "goal" | "goal_update" | "learning" | "memory"; id: string };
export type RecapMetric = { key: string; label: string; value: number; previous: number | null; definition: string; evidence: EvidenceRef[] };
export type RecapMoment = { kind: "shipped" | "decision" | "goal_done" | "goal_update" | "learning" | "blocker_resolved" | "memory"; title: string; date: string; evidence: EvidenceRef };
export type RecapChapter = { title: string; text: string; evidence: EvidenceRef[]; author: "ai" | "rules" };

/**
 * Recaps (FR-056 to FR-061, FR-102). Metrics come from deterministic queries; chapters are AI
 * interpretation that must cite moments and may only use numbers the metrics measured. The
 * audience is fixed at generation: records are included only if everyone in it may see them.
 */
export const recaps = pgTable(
  "recaps",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    createdByMemberId: uuid("created_by_member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    kind: text().$type<"recap" | "contribution">().notNull().default("recap"),
    subject: jsonb().$type<RecapSubject>().notNull(),
    period: jsonb().$type<RecapPeriod>().notNull(),
    title: text().notNull(),
    audience: text().$type<"private" | "team" | "workspace">().notNull().default("private"),
    audienceTeamId: uuid("audience_team_id"),
    status: text().$type<"ready" | "insufficient">().notNull(),
    metrics: jsonb().$type<RecapMetric[]>().notNull(),
    moments: jsonb().$type<RecapMoment[]>().notNull(),
    chapters: jsonb().$type<RecapChapter[]>().notNull().default([]),
    reflection: text(),
    model: text(),
    inputHash: text("input_hash").notNull(),
    /** Public share link (FR-059): the snapshot lives in Blobs under this token; null when not shared. */
    shareToken: text("share_token").unique(),
    sharedAt: ts("shared_at"),
    generatedAt: ts("generated_at").notNull().defaultNow(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("recaps_ws_idx").on(t.workspaceId, t.createdAt.desc()), index("recaps_creator_idx").on(t.createdByMemberId, t.createdAt.desc())],
);
