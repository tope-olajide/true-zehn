import { date, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export type SavedKeyPoint = { text: string; evidenceIds: string[] };

/**
 * One saved Morning Brief per person, scope (me or a team), and local date. Past days are immutable
 * snapshots; today's row is replaced on regenerate (FR-008, FR-010, FR-012).
 */
export const briefs = pgTable(
  "briefs",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    scopeKey: text("scope_key").notNull(), // "me" | "team:<uuid>"
    briefDate: date("brief_date").notNull(),
    headline: text().notNull(),
    keyPoints: jsonb("key_points").$type<SavedKeyPoint[]>().notNull(),
    snapshot: jsonb().$type<Record<string, unknown>>().notNull(),
    inputHash: text("input_hash").notNull(),
    source: text().$type<"ai" | "rules">().notNull(),
    model: text(),
    fallbackReason: text("fallback_reason"),
    generatedAt: ts("generated_at").notNull().defaultNow(),
    viewedAt: ts("viewed_at"),
    doneAt: ts("done_at"),
  },
  (t) => [uniqueIndex("briefs_member_scope_date_uq").on(t.memberId, t.scopeKey, t.briefDate), index("briefs_member_date_idx").on(t.memberId, t.briefDate.desc())],
);

/** Every AI call and skip, for quotas, the monthly budget, and Admin → Usage (FR-090). */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    feature: text().notNull(), // brief | ...
    model: text(),
    status: text().$type<"ok" | "error" | "rejected" | "skipped" | "blocked">().notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    estCredits: numeric("est_credits", { precision: 10, scale: 4 }).notNull().default("0"),
    detail: text(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("ai_usage_created_idx").on(t.createdAt.desc()), index("ai_usage_user_created_idx").on(t.userId, t.createdAt.desc())],
);
