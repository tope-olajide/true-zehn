import { foreignKey, index, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { workspaceMembers, workspaces } from "./workspace";

const ts = (name: string) => timestamp(name, { withTimezone: true });

/** Records people can discuss (FR-023, FR-065). Access is the record's own: no separate sharing. */
export const discussableTypes = ["activity", "checkin", "goal", "learning", "memory"] as const;
export type DiscussableType = (typeof discussableTypes)[number];

/**
 * Comments on shared records, with one level of replies (a thread under each top-level comment).
 * Deleting keeps the row as "Comment deleted" so replies stay in context.
 */
export const comments = pgTable(
  "comments",
  {
    id: uuid().primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    targetType: text("target_type").$type<DiscussableType>().notNull(),
    targetId: uuid("target_id").notNull(),
    parentId: uuid("parent_id"),
    authorMemberId: uuid("author_member_id").notNull(),
    body: text().notNull(),
    editedAt: ts("edited_at"),
    deletedAt: ts("deleted_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("comments_target_idx").on(t.workspaceId, t.targetType, t.targetId, t.createdAt),
    index("comments_parent_idx").on(t.parentId),
    foreignKey({ columns: [t.parentId], foreignColumns: [t.id], name: "comments_parent_fk" }).onDelete("cascade"),
    foreignKey({ columns: [t.authorMemberId, t.workspaceId], foreignColumns: [workspaceMembers.id, workspaceMembers.workspaceId], name: "comments_author_ws_fk" }).onDelete("cascade"),
  ],
);

export const REACTIONS = ["👍", "🎉", "❤️", "👀", "🙏", "💡"] as const;
export type Reaction = (typeof REACTIONS)[number];

/** One reaction per person, emoji and target. Targets are records or comments. */
export const reactions = pgTable(
  "reactions",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    targetType: text("target_type").$type<DiscussableType | "comment">().notNull(),
    targetId: uuid("target_id").notNull(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    emoji: text().$type<Reaction>().notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.targetType, t.targetId, t.memberId, t.emoji] }), index("reactions_target_idx").on(t.workspaceId, t.targetType, t.targetId)],
);

/** Who a comment mentioned. Only members who can see the record are ever stored (and notified). */
export const mentions = pgTable(
  "mentions",
  {
    commentId: uuid("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("mentions_uq").on(t.commentId, t.memberId), index("mentions_member_idx").on(t.memberId)],
);
