import "server-only";
import { and, desc, eq, gte, lt, or, sql } from "drizzle-orm";
import { myTeams, visibleTo } from "@/server/activity/service";
import { getDb } from "@/server/db";
import { activities, activityKinds, teams, user, workspaceMembers } from "@/server/db/schema";
import { decodeCursor, encodeCursor } from "@/server/activity/filters";
import type { Actor } from "@/server/workspaces/service";

/** GET /api/v1/activities: what the key's owner can see, newest first, keyset-paged. */
export async function apiActivities(actor: Actor, q: URLSearchParams) {
  const teamIds = (await myTeams(actor)).map((t) => t.id);
  const limit = Math.min(100, Math.max(1, Number(q.get("limit")) || 50));
  const kind = q.get("kind");
  const since = q.get("since") && !Number.isNaN(Date.parse(q.get("since")!)) ? new Date(q.get("since")!) : null;
  const cursor = decodeCursor(q.get("cursor"));
  const rows = await getDb()
    .select({ id: activities.id, kind: activities.kind, title: activities.title, body: activities.body, url: activities.url, source: activities.source, visibility: activities.visibility, occurredAt: activities.occurredAt, team: teams.name, actor: user.name, actorType: user.memberType })
    .from(activities)
    .innerJoin(workspaceMembers, eq(workspaceMembers.id, activities.actorMemberId))
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .leftJoin(teams, eq(teams.id, activities.teamId))
    .where(
      and(
        visibleTo(actor, teamIds),
        kind && (activityKinds as readonly string[]).includes(kind) ? sql`${activities.kind} = ${kind}` : undefined,
        since ? gte(activities.occurredAt, since) : undefined,
        cursor ? or(lt(activities.occurredAt, cursor.at), and(eq(activities.occurredAt, cursor.at), lt(activities.id, cursor.id))) : undefined,
      ),
    )
    .orderBy(desc(activities.occurredAt), desc(activities.id))
    .limit(limit + 1);
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    data: items.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, url: r.url, source: r.source, visibility: r.visibility, occurred_at: r.occurredAt.toISOString(), team: r.team, actor: { name: r.actor, type: r.actorType } })),
    next_cursor: rows.length > limit && last ? encodeCursor(last.occurredAt, last.id) : null,
  };
}
