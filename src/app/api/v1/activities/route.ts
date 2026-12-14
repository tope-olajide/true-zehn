import { z } from "zod";
import { captureActivity } from "@/server/activity/service";
import { json, v1 } from "@/server/api/http";
import { apiActivities } from "@/server/api/read";
import { apiIdempotencyKey } from "@/server/api/rules";

/** GET /api/v1/activities?since=&kind=&limit=&cursor= : activity the key's owner can see. */
export const GET = v1<object>("activities:read", async ({ auth, request }) => json(await apiActivities(auth.actor, new URL(request.url).searchParams)));

const body = z
  .object({
    kind: z.enum(["shipped", "progress", "decision", "blocker", "plan", "action"]),
    title: z.string().trim().min(3).max(160),
    body: z.string().trim().max(4000).optional(),
    url: z.url({ protocol: /^https?$/ }).max(2000).optional(),
    visibility: z.enum(["private", "workspace"]).optional(),
  })
  .strict();

/**
 * POST /api/v1/activities: logs work as the key's owner. Send an Idempotency-Key header to make
 * retries safe: the same key inserts once and answers with the same id.
 */
export const POST = v1<object>("activities:write", async ({ auth, request, body: raw }) => {
  const p = body.safeParse(raw);
  if (!p.success) return json({ error: "Invalid payload.", issues: p.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`) }, 422);
  const key = apiIdempotencyKey(auth.tokenId, request.headers.get("idempotency-key"), crypto.randomUUID());
  const r = await captureActivity(auth.actor, { kind: p.data.kind, title: p.data.title, body: p.data.body ?? null, url: p.data.url ?? null, teamId: null, projectId: null, newProjectName: null, visibility: p.data.visibility ?? "workspace", assigneeMemberId: null, dueOn: null, followsUpId: null, idempotencyKey: key });
  return json({ id: r.id, duplicate: r.duplicate }, r.duplicate ? 200 : 201);
});