import { getCurrentUser } from "@/server/auth/session";
import { recapMarkdown } from "@/server/recaps/rules";
import { getRecap } from "@/server/recaps/service";
import { getMemberWorkspace, toActor } from "@/server/workspaces/service";

/** Markdown export of a recap or contribution record (FR-062, FR-102), for people who can see it. */
export async function GET(request: Request, ctx: RouteContext<"/api/recaps/[id]/markdown">) {
  const { id } = await ctx.params;
  const url = new URL(request.url);
  const notFound = () => new Response("Not found", { status: 404 });
  const me = await getCurrentUser();
  if (!me) return notFound();
  const ws = await getMemberWorkspace(url.searchParams.get("w") ?? "", me.id);
  if (!ws) return notFound();
  const actor = toActor(ws, me.id);
  const data = await getRecap(actor, id).catch(() => null);
  if (!data) return notFound();
  const origin = url.origin;
  const path: Record<string, string> = { activity: "activity", goal: "goals", goal_update: "goals", learning: "library", memory: "memory", checkin: "check-ins/team" };
  const md = recapMarkdown(data.r, (e) => `${origin}/w/${ws.slug}/${path[e.type]}/${e.id}`);
  const name = data.r.title.replace(/[^\w -]+/g, "").trim().replace(/\s+/g, "-").slice(0, 80) || "recap";
  return new Response(md, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.md"`, "Cache-Control": "private, no-store" } });
}
