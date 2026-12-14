import { json, v1 } from "@/server/api/http";
import { searchMemory } from "@/server/memory/service";

/** GET /api/v1/memory?q= : decisions, lessons and processes the key's owner can see. */
export const GET = v1<object>("memory:read", async ({ auth, request }) => {
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 200);
  const r = await searchMemory(auth.actor, { q, type: null, projectId: null, topic: null, status: "active" });
  return json({ data: r });
});