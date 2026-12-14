import { getCurrentUser } from "@/server/auth/session";
import { auditCsv } from "@/server/governance/service";
import { getMemberWorkspace, toActor } from "@/server/workspaces/service";

/** Audit log as CSV (FR-074), for people who can view the audit log. */
export async function GET(request: Request) {
  const me = await getCurrentUser();
  const ws = me ? await getMemberWorkspace(new URL(request.url).searchParams.get("w") ?? "", me.id) : null;
  if (!me || !ws) return new Response("Not found", { status: 404 });
  const csv = await auditCsv(toActor(ws, me.id)).catch(() => null);
  if (csv === null) return new Response("Not found", { status: 404 });
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="truezehn-audit-${ws.slug}.csv"`, "Cache-Control": "private, no-store" } });
}