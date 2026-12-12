import { ScrollTextIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AUDIT_PAGE, listAudit, type AuditRow } from "@/server/audit";
import { can } from "@/server/authz/policy";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Audit log" };

const labels: Record<string, string> = {
  "workspace.created": "Created the workspace",
  "workspace.updated": "Changed workspace settings",
  "member.joined": "Joined with an invite link",
  "member.left": "Left the workspace",
  "member.role_changed": "Changed a role",
  "member.disabled": "Turned off someone's access",
  "member.enabled": "Turned someone's access back on",
  "member.removed": "Removed someone",
  "invite.created": "Created an invite link",
  "invite.revoked": "Turned off an invite link",
  "team.created": "Created a team",
  "team.updated": "Changed a team",
  "team.deleted": "Deleted a team",
  "team.joined": "Joined a team",
  "team.left": "Left a team",
  "team.member_added": "Added someone to a team",
  "team.member_removed": "Removed someone from a team",
  "team.member_role_changed": "Changed a team role",
};

function detail(r: AuditRow): string {
  const m = r.metadata;
  if (r.action === "member.role_changed") return `${String(m.from)} → ${String(m.to)}`;
  if (r.action === "team.created" || r.action === "team.deleted") return String(m.name ?? "");
  if (r.action === "invite.created" || r.action === "member.joined") return `Role: ${String(m.role ?? "").replace("_", " ")}`;
  if (r.action === "team.member_added" || r.action === "team.member_role_changed") return `As ${String(m.role ?? "member")}`;
  return "";
}

async function Audit({ params, searchParams }: { params: PageProps<"/w/[workspace]/settings/audit">["params"]; searchParams: PageProps<"/w/[workspace]/settings/audit">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor } = await requireWorkspace(slug);
  if (!can(actor.role, "audit.view")) notFound();
  const beforeRaw = typeof sp.before === "string" ? new Date(sp.before) : undefined;
  const before = beforeRaw && !Number.isNaN(beforeRaw.getTime()) ? beforeRaw : undefined;
  const rows = await listAudit(actor, before);
  const page = rows.slice(0, AUDIT_PAGE);
  const more = rows.length > AUDIT_PAGE;

  return (
    <SectionCard title="Audit log" icon={ScrollTextIcon} description="Sensitive changes in this workspace, newest first. Entries can't be edited.">
      {page.length ? (
        <div className="flex flex-col gap-4">
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Who</TableHead>
                  <TableHead>What</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {page.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap">
                      <time dateTime={r.createdAt.toISOString()}>{r.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC</time>
                    </TableCell>
                    <TableCell>{r.actorName ? `${r.actorName}${r.actorUsername ? ` (@${r.actorUsername})` : ""}` : "Former member"}</TableCell>
                    <TableCell>{labels[r.action] ?? r.action}</TableCell>
                    <TableCell className="text-muted-foreground">{detail(r)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex gap-2">
            {before ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/w/${slug}/settings/audit`}>Newest</Link>
              </Button>
            ) : null}
            {more ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/w/${slug}/settings/audit?before=${encodeURIComponent(page[page.length - 1].createdAt.toISOString())}`}>Older entries</Link>
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
      )}
    </SectionCard>
  );
}

export default function AuditPage(props: PageProps<"/w/[workspace]/settings/audit">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Audit params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
