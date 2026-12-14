import { json, v1 } from "@/server/api/http";
import { ingestSourceEvents } from "@/server/api/service";

/**
 * POST /api/v1/sources/{slug}/events: send one JSON event or an array (up to 100) to a custom
 * source. Its mapping turns each into activity; the same external id inserts once.
 */
export const POST = v1<{ slug: string }>(
  "sources:write",
  async ({ auth, body, params }) => {
    if (!/^[a-z0-9-]{2,40}$/.test(params.slug)) return json({ error: "Unknown source." }, 404);
    const events = Array.isArray(body) ? body : [body];
    const r = await ingestSourceEvents(auth, params.slug, events);
    return json(r, r.inserted ? 201 : 200);
  },
  { maxBody: 512 * 1024 },
);