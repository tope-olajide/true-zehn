import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const sourceTypes = ["activity", "checkin", "goal", "goal_update", "learning", "memory"] as const;
export type SourceType = (typeof sourceTypes)[number];
export type AskCitation = { ref: string; type: SourceType; id: string; date: string };
export type AskPlan = { terms: string[]; from: string | null; to: string | null; types: SourceType[]; teamId: string | null; projectId: string | null; source: string | null; actorType: "human" | "agent" | null; planner: "ai" | "rules" };

/** Ask Zehn conversations, one per thread (FR-049). Private to the person asking. */
export const askConversations = pgTable(
  "ask_conversations",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    title: text().notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("ask_conversations_member_idx").on(t.memberId, t.updatedAt.desc())],
);

/**
 * Questions and answers. Citations store only type and id: titles and links are resolved at read
 * time against the reader's permissions, so a citation never outlives access to its record.
 */
export const askMessages = pgTable(
  "ask_messages",
  {
    id: uuid().primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => askConversations.id, { onDelete: "cascade" }),
    role: text().$type<"user" | "assistant">().notNull(),
    content: text().notNull(),
    plan: jsonb().$type<AskPlan>(),
    citations: jsonb().$type<AskCitation[]>().notNull().default([]),
    coverage: text(),
    status: text().$type<"answered" | "insufficient" | "unverified" | "error">(),
    model: text(),
    savedAt: ts("saved_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("ask_messages_conversation_idx").on(t.conversationId, t.createdAt)],
);
