import { getCurrentUser } from "@/server/auth/session";
import { recapPdf } from "@/server/recaps/pdf";
import { recapSnapshot } from "@/server/recaps/service";
import { fileName } from "@/server/recaps/snapshot";
import { getMemberWorkspace, toActor } from "@/server/workspaces/service";

/** PDF export of a recap or contribution record (FR-062), for people who can see it. */
export async function GET(request: Request, ctx: RouteContext<"/api/recaps/[id]/pdf">) {
  const { id } = await ctx.params;
  const url = new URL(request.url);
  const notFound = () => new Response("Not found", { status: 404 });
  const me = await getCurrentUser();
  if (!me) return notFound();
  const ws = await getMemberWorkspace(url.searchParams.get("w") ?? "", me.id);
  if (!ws) return notFound();
  const data = await recapSnapshot(toActor(ws, me.id), id).catch(() => null);
  if (!data) return notFound();
  const bytes = await recapPdf(data.snapshot);
  return new Response(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${fileName(data.snapshot.title)}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
