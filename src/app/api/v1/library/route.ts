import { z } from "zod";
import { ServiceError } from "@/server/errors";
import { authCapture } from "@/server/library/capture-service";
import { parseTopics } from "@/server/library/rules";
import { captureLearning } from "@/server/library/service";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const body = z
  .object({
    url: z.url({ protocol: /^https?$/ }).max(2000),
    title: z.string().trim().max(200).optional(),
    notes: z.string().trim().max(5000).optional(),
    topics: z.string().max(300).optional(),
    visibility: z.enum(["private", "workspace"]).optional(),
  })
  .strict();

/**
 * Saves a page to the token owner's Library (browser extension, scripts). Bearer capture token
 * with the library:write scope; the page is fetched through the same SSRF guard as the app.
 */
export async function POST(request: Request) {
  const auth = await authCapture(request.headers.get("authorization"));
  if ("error" in auth) return json({ error: auth.error }, auth.status);
  const raw = await request.text();
  if (raw.length > 16 * 1024) return json({ error: "Body too large (16 KB max)." }, 413);
  let parsed;
  try {
    parsed = body.safeParse(JSON.parse(raw));
  } catch {
    return json({ error: "Send JSON." }, 400);
  }
  if (!parsed.success) return json({ error: "Invalid payload.", issues: parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`) }, 422);
  const d = parsed.data;
  try {
    const r = await captureLearning(auth.actor, { url: d.url, title: d.title ?? null, author: null, type: null, topics: parseTopics(d.topics ?? ""), notes: d.notes ?? null, visibility: d.visibility ?? "private", teamId: null, projectId: null, status: "inbox", pdf: null });
    const origin = new URL(request.url).origin;
    return json({ ok: true, id: r.id, warning: r.warning, url: `${origin}/w/${auth.actor.workspaceSlug}/library/${r.id}` }, 201);
  } catch (e) {
    if (e instanceof ServiceError) return json({ error: e.message }, 422);
    throw e;
  }
}
