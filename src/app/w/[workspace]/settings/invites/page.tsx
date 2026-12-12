import { HistoryIcon, LinkIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { parentOptions } from "@/components/people/team-tree";
import { CreateInviteForm, InvitesTable } from "@/components/settings/invites-panel";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { can, invitableRoles } from "@/server/authz/policy";
import { listInvites } from "@/server/invites/service";
import { emailConfig } from "@/server/channels/config";
import { listTeams } from "@/server/teams/service";
import { buildTree, flattenTree } from "@/server/teams/tree";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Invites" };

async function Invites({ params }: { params: PageProps<"/w/[workspace]/settings/invites">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  if (!can(actor.role, "invites.create")) notFound();
  const [invites, teams, email] = await Promise.all([listInvites(actor), listTeams(actor), emailConfig()]);
  const options = parentOptions(flattenTree(buildTree(teams, (t) => t.name)));
  const allowedTeams = new Set(teams.filter((t) => t.canManage || t.visibility === "open").map((t) => t.id));
  const manageAll = can(actor.role, "invites.manage");

  return (
    <>
      <SectionCard title="Invite people" icon={LinkIcon} description={`Create a link that adds people to ${workspace.name}. New people register first, then join.`}>
        <CreateInviteForm slug={slug} roles={invitableRoles(actor.role)} teams={options.filter((o) => allowedTeams.has(o.id))} emailOn={Boolean(email)} workspaceName={workspace.name} />
      </SectionCard>
      <SectionCard title={manageAll ? "All invite links" : "Your invite links"} icon={HistoryIcon} description="The 100 most recent. Turn off a link to stop it working straight away.">
        <InvitesTable
          slug={slug}
          dates={{ format: workspace.dateFormat, timeZone: workspace.timezone }}
          rows={invites.map((i) => ({
            id: i.id,
            role: i.role,
            teamName: i.teamName,
            note: i.note,
            uses: i.uses,
            maxUses: i.maxUses,
            expiresAt: i.expiresAt,
            createdByName: i.createdByName,
            canRevoke: manageAll || i.createdByMe,
            status: i.status,
          }))}
        />
      </SectionCard>
    </>
  );
}

export default function InvitesPage(props: PageProps<"/w/[workspace]/settings/invites">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Invites params={props.params} />
    </Suspense>
  );
}
