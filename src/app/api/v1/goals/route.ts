import { json, v1 } from "@/server/api/http";
import { visibleGoals } from "@/server/goals/service";

/** GET /api/v1/goals: active goals the key's owner can see. */
export const GET = v1<object>("goals:read", async ({ auth }) => {
  const goals = await visibleGoals(auth.actor);
  return json({ data: goals.map((g) => ({ id: g.id, title: g.title, type: g.type, status: g.status, progress: Math.round(g.progress), confidence: g.confidence, owner: g.ownerName, team: g.teamName, due_date: g.dueDate, parent_id: g.parentId, last_update_at: g.lastUpdateAt?.toISOString() ?? null })) });
});