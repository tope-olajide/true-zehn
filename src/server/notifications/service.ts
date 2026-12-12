import "server-only";
import { and, count, desc, eq, inArray, isNull, lt } from "drizzle-orm";
import { getDb } from "@/server/db";
import { notificationDeliveries, notifications, notificationSettings, type NotificationPrefs } from "@/server/db/schema";
import type { Actor } from "@/server/workspaces/service";
import { withDefaults } from "./prefs";
import { CATEGORIES, type Category } from "./types";

export const PAGE = 30;

export async function unreadCount(actor: Actor): Promise<number> {
  const [r] = await getDb()
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.recipientMemberId, actor.memberId), isNull(notifications.readAt)));
  return r.n;
}

export type NotificationFilter = { category: Category | null; unread: boolean; before: Date | null };

export async function listNotifications(actor: Actor, f: NotificationFilter, limit = PAGE) {
  const rows = await getDb()
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.recipientMemberId, actor.memberId),
        f.category ? eq(notifications.category, f.category) : undefined,
        f.unread ? isNull(notifications.readAt) : undefined,
        f.before ? lt(notifications.createdAt, f.before) : undefined,
      ),
    )
    .orderBy(desc(notifications.createdAt))
    .limit(limit + 1);
  return { items: rows.slice(0, limit), hasMore: rows.length > limit };
}

export async function deliveriesFor(ids: string[]) {
  if (!ids.length) return [];
  return getDb().select().from(notificationDeliveries).where(inArray(notificationDeliveries.notificationId, ids));
}

/** Marks one, several, or all of the actor's notifications read (or unread). */
export async function markRead(actor: Actor, ids: string[] | "all", read = true): Promise<void> {
  await getDb()
    .update(notifications)
    .set({ readAt: read ? new Date() : null })
    .where(and(eq(notifications.recipientMemberId, actor.memberId), ids === "all" ? isNull(notifications.readAt) : inArray(notifications.id, ids)));
}

/** Opening a notification marks it read and returns where it points (only the recipient's own). */
export async function openNotification(actor: Actor, id: string): Promise<string | null> {
  const [row] = await getDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.recipientMemberId, actor.memberId), eq(notifications.id, id)))
    .returning({ href: notifications.href });
  return row?.href ?? null;
}

export async function getSettings(actor: Actor) {
  const [row] = await getDb().select().from(notificationSettings).where(eq(notificationSettings.memberId, actor.memberId)).limit(1);
  return { prefs: withDefaults(row?.prefs), focusUntil: row?.focusUntil ?? null, snoozedUntil: row?.snoozedUntil ?? null };
}

export async function saveSettings(actor: Actor, patch: { prefs?: NotificationPrefs; focusUntil?: Date | null; snoozedUntil?: Date | null }): Promise<void> {
  const current = await getSettings(actor);
  const values = {
    memberId: actor.memberId,
    workspaceId: actor.workspaceId,
    prefs: patch.prefs ?? current.prefs,
    focusUntil: patch.focusUntil === undefined ? current.focusUntil : patch.focusUntil,
    snoozedUntil: patch.snoozedUntil === undefined ? current.snoozedUntil : patch.snoozedUntil,
    updatedAt: new Date(),
  };
  await getDb().insert(notificationSettings).values(values).onConflictDoUpdate({ target: notificationSettings.memberId, set: values });
}

export function isCategory(v: unknown): v is Category {
  return typeof v === "string" && v in CATEGORIES;
}
