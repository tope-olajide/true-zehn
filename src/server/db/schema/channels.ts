import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

/**
 * One-time codes that prove a person owns the email on their account (FR-092). Only the hash is
 * stored; a code lasts 15 minutes and allows 5 tries.
 */
export const emailCodes = pgTable("email_codes", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  email: text().notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: integer().notNull().default(0),
  expiresAt: ts("expires_at").notNull(),
  sentAt: ts("sent_at").notNull().defaultNow(),
});

/**
 * A person's own Slack or Teams destination in a workspace (FR-085): a Slack member ID for direct
 * messages, or a Teams Workflows webhook that posts to their chat. `target` is AES-256-GCM ciphertext.
 */
export const channelLinks = pgTable(
  "channel_links",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    provider: text().$type<"slack" | "teams">().notNull(),
    target: text().notNull(),
    label: text().notNull(),
    status: text().$type<"active" | "error">().notNull().default("active"),
    failures: integer().notNull().default(0),
    lastError: text("last_error"),
    lastSuccessAt: ts("last_success_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("channel_links_member_provider_uq").on(t.memberId, t.provider)],
);

export type ChannelPostPayload = { title: string; body: string | null; path: string; lines?: string[] };

/**
 * Messages posted to a workspace's shared Slack or Teams channel (FR-029, FR-086), with the same
 * status and retry fields as personal deliveries. The dedupe key stops the same record posting twice.
 */
export const channelPosts = pgTable(
  "channel_posts",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: text().$type<"slack" | "teams">().notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    payload: jsonb().$type<ChannelPostPayload>().notNull(),
    status: text().$type<"sent" | "queued" | "failed" | "dead">().notNull().default("queued"),
    reason: text(),
    attempts: integer().notNull().default(0),
    nextAttemptAt: ts("next_attempt_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("channel_posts_uq").on(t.workspaceId, t.provider, t.dedupeKey), index("channel_posts_status_idx").on(t.status, t.nextAttemptAt)],
);
