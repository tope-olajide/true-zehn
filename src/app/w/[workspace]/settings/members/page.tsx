import { ShieldIcon, UsersRoundIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { MembersTable } from "@/components/settings/members-table";
import { RoleBadge } from "@/components/shared/role-badge";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { can, roleDescriptions } from "@/server/authz/policy";
import { workspaceRoles } from "@/server/db/schema/workspace";
import { listMembers } from "@/server/members/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Members and roles" };

async function Members({ params }: { params: PageProps<"/w/[workspace]/settings/members">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const members = await listMembers(actor);
  const canManage = can(actor.role, "members.manage");
  return (
    <>
      <SectionCard
        title="Members"
        icon={UsersRoundIcon}
        description={canManage ? "Change roles, turn off access, or remove people. Every change is recorded in the audit log." : "Everyone in this workspace and their role."}
      >
        <MembersTable
          slug={slug}
          actor={{ role: actor.role, memberId: actor.memberId }}
          canManage={canManage}
          dates={{ format: workspace.dateFormat, timeZone: workspace.timezone }}
          rows={members.map((m) => ({
            memberId: m.memberId,
            name: m.name,
            username: m.username,
            title: m.title,
            avatarKey: m.avatarKey,
            role: m.role,
            status: m.status,
            memberType: m.memberType,
            joinedAt: m.joinedAt,
            teams: m.teams.map((t) => ({ id: t.id, name: t.name })),
          }))}
        />
      </SectionCard>
      <SectionCard title="What each role can do" icon={ShieldIcon}>
        <dl className="grid gap-3 sm:grid-cols-[auto_1fr] sm:gap-x-6">
          {[...workspaceRoles].map((r) => (
            <div key={r} className="contents">
              <dt>
                <RoleBadge role={r} />
              </dt>
              <dd className="text-sm text-muted-foreground">{roleDescriptions[r]}</dd>
            </div>
          ))}
        </dl>
      </SectionCard>
    </>
  );
}

export default function MembersPage(props: PageProps<"/w/[workspace]/settings/members">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Members params={props.params} />
    </Suspense>
  );
}
