import { and, eq } from "drizzle-orm";
import { getCurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { learningItems, teamMembers, workspaceMembers } from "@/server/db/schema";
import { readPdf } from "@/server/library/files";
import { canSeeItem } from "@/server/library/rules";

/** Serves an uploaded PDF to people who can see its library item (private items: the owner only). */
export async function GET(_req: Request, ctx: RouteContext<"/api/library-files/[id]">) {
  const { id } = await ctx.params;
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!/^[0-9a-f-]{36}$/.test(id)) return notFound();
  const me = await getCurrentUser();
  if (!me) return notFound();
  const db = getDb();
  const [item] = await db.select({ workspaceId: learningItems.workspaceId, ownerMemberId: learningItems.ownerMemberId, visibility: learningItems.visibility, teamId: learningItems.teamId, pdfKey: learningItems.pdfKey, title: learningItems.title }).from(learningItems).where(eq(learningItems.id, id)).limit(1);
  if (!item?.pdfKey) return notFound();
  const [m] = await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, item.workspaceId), eq(workspaceMembers.userId, me.id), eq(workspaceMembers.status, "active"))).limit(1);
  if (!m) return notFound();
  const teams = await db.select({ id: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.memberId, m.id));
  if (!canSeeItem({ memberId: m.id, teamIds: new Set(teams.map((t) => t.id)) }, item)) return notFound();
  const data = await readPdf(item.pdfKey);
  if (!data) return notFound();
  const name = item.title.replace(/[^\w .-]+/g, "").slice(0, 80) || "document";
  return new Response(data, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}.pdf"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}
