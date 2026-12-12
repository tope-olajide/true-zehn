import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

/** In-app notifications (FR-066, FR-079). One row per recipient; dedupe_key stops repeats. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    recipientMemberId: uuid("recipient_member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    type: text().notNull(),
    category: text().notNull(),
    title: text().notNull(),
    body: text(),
    href: text().notNull(),
    actorMemberId: uuid("actor_member_id").references(() => workspaceMembers.id, { onDelete: "set null" }),
    teamId: uuid("team_id"),
    dedupeKey: text("dedupe_key").notNull(),
    quiet: text(), // why it arrived silently (quiet hours, focus, snooze), or null
    lines: jsonb().$type<string[]>(), // extra lines for email, Slack and Teams (e.g. the brief's key points)
    readAt: ts("read_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("notifications_recipient_dedupe_uq").on(t.recipientMemberId, t.dedupeKey),
    index("notifications_recipient_created_idx").on(t.recipientMemberId, t.createdAt.desc()),
  ],
);

/** Delivery record per channel (FR-086): status, attempts, and why something wasn't sent. */
export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuid().primaryKey().defaultRandom(),
    notificationId: uuid("notification_id")
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    channel: text().notNull(), // in_app | push | email | teams | slack
    status: text().$type<"sent" | "queued" | "digest" | "suppressed" | "failed" | "dead">().notNull(),
    reason: text(),
    attempts: integer().notNull().default(0),
    nextAttemptAt: ts("next_attempt_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("notification_deliveries_uq").on(t.notificationId, t.channel), index("notification_deliveries_status_idx").on(t.status, t.nextAttemptAt)],
);

export type ChannelPrefs = { in_app: boolean; push: boolean; email: boolean; teams: boolean; slack: boolean };
export type NotificationPrefs = {
  categories: Record<string, { channels: ChannelPrefs; mode: "immediate" | "digest" }>;
  quietHours: { enabled: boolean; start: string; end: string };
  workingDaysOnly: boolean;
  mutedTeams: string[];
};

export const notificationSettings = pgTable("notification_settings", {
  memberId: uuid("member_id")
    .primaryKey()
    .references(() => workspaceMembers.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  prefs: jsonb().$type<NotificationPrefs>().notNull(),
  focusUntil: ts("focus_until"),
  snoozedUntil: ts("snoozed_until"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
