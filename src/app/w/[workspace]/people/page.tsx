import { NetworkIcon, UserPlusIcon, UsersIcon, UsersRoundIcon } from "lucide-react";
import { OrgChart } from "@/components/people/org-chart";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PersonCard } from "@/components/people/person-card";
import { CreateTeamDialog } from "@/components/people/team-form";
import { parentOptions, TeamTree } from "@/components/people/team-tree";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Button } from "@/components/ui/button";
import { can } from "@/server/authz/policy";
import { listMembers } from "@/server/members/service";
import { listTeams } from "@/server/teams/service";
import { buildTree, flattenTree } from "@/server/teams/tree";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Teams & People" };

async function People({ params }: { params: PageProps<"/w/[workspace]/people">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const [teams, members] = await Promise.all([listTeams(actor), listMembers(actor)]);
  const roots = buildTree(teams, (t) => t.name);
  const parents = parentOptions(flattenTree(roots));
  const canCreate = can(actor.role, "teams.create");
  const canInvite = can(actor.role, "invites.create");
  const active = members.filter((m) => m.status === "active");
  const now = new Date();

  return (
    <>
      <PageHeader
        title="Teams & People"
        description="Who's here, which teams they're on, and how teams fit together."
        actions={
          <>
            {canInvite ? (
              <Button asChild size="sm" variant="outline">
                <Link href={`/w/${slug}/settings/invites`}>
                  <UserPlusIcon data-icon="inline-start" />
                  Invite people
                </Link>
              </Button>
            ) : null}
            {canCreate ? <CreateTeamDialog slug={slug} parents={parents} /> : null}
          </>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <SectionCard title="Teams" icon={UsersIcon} description={`${teams.length} ${teams.length === 1 ? "team" : "teams"} you can see.`}>
          {teams.length ? (
            <TeamTree roots={roots} slug={slug} />
          ) : (
            <EmptyState
              icon={UsersIcon}
              title="No teams yet"
              description={canCreate ? "Teams group people, their check-ins and goals. Create the first one." : "A team lead or admin creates teams. You'll see open ones here."}
              action={canCreate ? <CreateTeamDialog slug={slug} parents={parents} /> : undefined}
            />
          )}
        </SectionCard>
        <SectionCard title="People" icon={UsersRoundIcon} description={`${active.length} ${active.length === 1 ? "person" : "people"} in ${workspace.name}.`}>
          <ul className="grid gap-3 sm:grid-cols-2">
            {active.map((m) => (
              <PersonCard key={m.memberId} person={m} slug={slug} workspaceZone={workspace.timezone} now={now} />
            ))}
          </ul>
        </SectionCard>
      </div>
      <SectionCard title="Org chart" icon={NetworkIcon} description="Who reports to whom, from the manager each person sets on their profile.">
        <OrgChart slug={slug} people={active} />
      </SectionCard>
    </>
  );
}

export default function PeoplePage(props: PageProps<"/w/[workspace]/people">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <People params={props.params} />
    </Suspense>
  );
}
