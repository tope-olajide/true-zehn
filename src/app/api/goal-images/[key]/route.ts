import { and, eq } from "drizzle-orm";
import { getCurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db";
import { workspaceMembers } from "@/server/db/schema";
import { readGoalImage } from "@/server/goals/images";

/** Serves a goal-update image to signed-in members of the image's workspace only. */
export async function GET(_req: Request, ctx: RouteContext<"/api/goal-images/[key]">) {
  const { key } = await ctx.params;
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const me = await getCurrentUser();
  if (!me) return notFound();
  const img = await readGoalImage(key);
  if (!img) return notFound();
  const [m] = await getDb()
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, img.workspaceId), eq(workspaceMembers.userId, me.id), eq(workspaceMembers.status, "active")))
    .limit(1);
  if (!m) return notFound();
  return new Response(img.data, {
    headers: {
      "Content-Type": img.contentType,
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
