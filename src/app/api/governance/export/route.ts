import { getCurrentUser } from "@/server/auth/session";
import { exportWorkspace } from "@/server/governance/service";
import { getMemberWorkspace, toActor } from "@/server/workspaces/service";

/** Workspace export (FR-073): every workspace table as JSON, secrets removed. Owners and admins. */
export async function GET(request: Request) {
  const me = await getCurrentUser();
  const ws = me ? await getMemberWorkspace(new URL(request.url).searchParams.get("w") ?? "", me.id) : null;
  if (!me || !ws || (ws.role !== "owner" && ws.role !== "admin")) return new Response("Not found", { status: 404 });
  const gen = exportWorkspace(toActor(ws, me.id));
  const enc = new TextEncoder();
  const body = new ReadableStream({
    async pull(controller) {
      const { value, done } = await gen.next();
      if (done) controller.close();
      else controller.enqueue(enc.encode(value));
    },
  });
  return new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="truezehn-${ws.slug}-${new Date().toISOString().slice(0, 10)}.json"`, "Cache-Control": "private, no-store" } });
}