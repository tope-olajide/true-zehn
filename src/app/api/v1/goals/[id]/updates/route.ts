import { z } from "zod";
import { json, v1 } from "@/server/api/http";
import { postUpdate } from "@/server/goals/service";

const body = z
  .object({
    body: z.string().trim().min(3).max(10_000),
    status: z.enum(["not_started", "on_track", "at_risk", "off_track", "done"]),
    progress: z.number().min(0).max(100).nullable().optional(),
    current_value: z.number().nullable().optional(),
    confidence: z.number().int().min(1).max(10).nullable().optional(),
  })
  .strict();

/** POST /api/v1/goals/{id}/updates: posts an update as the key's owner (owner, contributor or manager). */
export const POST = v1<{ id: string }>("goals:write", async ({ auth, body: raw, params }) => {
  if (!/^[0-9a-f-]{36}$/.test(params.id)) return json({ error: "Unknown goal." }, 404);
  const p = body.safeParse(raw);
  if (!p.success) return json({ error: "Invalid payload.", issues: p.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`) }, 422);
  const r = await postUpdate(auth.actor, params.id, { body: p.data.body, status: p.data.status, progress: p.data.progress ?? null, currentValue: p.data.current_value ?? null, confidence: p.data.confidence ?? null, aiDrafted: false });
  return json({ id: r.id }, 201);
});