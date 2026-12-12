import { AlertCircleIcon, ClockIcon, LockIcon, RocketIcon, ScaleIcon, SettingsIcon, TargetIcon, UsersIcon, UsersRoundIcon } from "lucide-react";
import { teamOverview } from "@/server/activity/feed";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddTeamMemberForm, DeleteTeamButton, JoinLeaveButton, TeamMemberMenu } from "@/components/people/team-actions";
import { CreateTeamDialog, EditTeamForm } from "@/components/people/team-form";
import { parentOptions } from "@/components/people/team-tree";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { localTime } from "@/lib/time";
import { can } from "@/server/authz/policy";
import { listMembers } from "@/server/members/service";
import { listTeamMembers, listTeams } from "@/server/teams/service";
import { buildTree, flattenTree } from "@/server/teams/tree";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Team" };

async function Team({ params }: { params: PageProps<"/w/[workspace]/people/teams/[team]">["params"] }) {
  const { workspace: slug, team: teamSlug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const teams = await listTeams(actor);
  const team = teams.find((t) => t.slug === teamSlug);
  // Private teams the actor can't see answer exactly like missing ones.
  if (!team) notFound();
  const [members, everyone, overview] = await Promise.all([listTeamMembers(actor, team.id), team.canManage ? listMembers(actor) : Promise.resolve([]), teamOverview(actor, team.id)]);
  const parent = team.parentTeamId ? teams.find((t) => t.id === team.parentTeamId) : undefined;
  const children = teams.filter((t) => t.parentTeamId === team.id);
  const parents = parentOptions(flattenTree(buildTree(teams, (t) => t.name)));
  const onTeam = new Set(members.map((m) => m.memberId));
  const candidates = everyone.filter((m) => m.status === "active" && !onTeam.has(m.memberId));
  const now = new Date();

  return (
    <>
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href={`/w/${slug}/people`}>Teams & People</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          {parent ? (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link href={`/w/${slug}/people/teams/${parent.slug}`}>{parent.name}</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
            </>
          ) : null}
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{team.name}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {team.name}
            {team.visibility === "private" ? (
              <Badge variant="outline">
                <LockIcon data-icon="inline-start" aria-hidden />
                Private
              </Badge>
            ) : null}
          </span>
        }
        description={team.description ?? (team.visibility === "private" ? "Only members and admins can see this team." : "An open team: anyone in the workspace can join.")}
        actions={
          <>
            <JoinLeaveButton slug={slug} teamId={team.id} isMember={Boolean(team.myRole)} canJoin={team.visibility === "open" && can(actor.role, "teams.join")} />
            {team.canManage ? <CreateTeamDialog slug={slug} parents={parents} defaultParentId={team.id} /> : null}
          </>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SectionCard title="Members" icon={UsersRoundIcon} description={`${members.length} ${members.length === 1 ? "person" : "people"}.`}>
          <div className="flex flex-col gap-4">
            {members.length ? (
              <ul className="flex flex-col divide-y">
                {members.map((m) => (
                  <li key={m.memberId} className="flex items-center gap-3 py-2">
                    <MemberAvatar name={m.name} avatarKey={m.avatarKey} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="flex flex-wrap items-center gap-2">
                        {m.username ? (
                          <Link href={`/w/${slug}/people/${m.username}`} className="truncate font-medium underline-offset-4 hover:underline">
                            {m.name}
                          </Link>
                        ) : (
                          <span className="font-medium">{m.name}</span>
                        )}
                        {m.teamRole === "lead" ? <Badge variant="secondary">Lead</Badge> : null}
                      </span>
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {m.title ? <span className="truncate">{m.title} ·</span> : null}
                        <ClockIcon className="size-3" aria-hidden />
                        {localTime(m.timezone ?? workspace.timezone, now)} local time
                      </span>
                    </div>
                    {team.canManage ? (
                      <TeamMemberMenu slug={slug} teamId={team.id} memberId={m.memberId} name={m.name} teamRole={m.teamRole} isSelf={m.memberId === actor.memberId} />
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Nobody is on this team yet.</p>
            )}
            {team.canManage ? <AddTeamMemberForm slug={slug} teamId={team.id} candidates={candidates} /> : null}
          </div>
        </SectionCard>
        <div className="flex flex-col gap-6">
          {(
            [
              ["Focus this week", TargetIcon, overview.focus, "Plans shared in the last 7 days."],
              ["What shipped", RocketIcon, overview.shipped, "Last 14 days."],
              ["Decisions", ScaleIcon, overview.decisions, "Last 14 days."],
              ["Open blockers", AlertCircleIcon, overview.blockers, "Not resolved yet."],
            ] as const
          ).map(([title, Icon, list, desc]) => (
            <SectionCard key={title} title={title} icon={Icon} description={desc}>
              {list.length ? (
                <ul className="flex flex-col gap-1.5 text-sm">
                  {list.map((a) => (
                    <li key={a.id}>
                      <span className="font-medium">{a.title}</span> <span className="text-muted-foreground">· {a.actorName}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Nothing yet.</p>
              )}
            </SectionCard>
          ))}
          <SectionCard title="Sub-teams" icon={UsersIcon}>
            {children.length ? (
              <ul className="flex flex-col gap-1">
                {children.map((c) => (
                  <li key={c.id} className="flex items-center gap-2">
                    <Link href={`/w/${slug}/people/teams/${c.slug}`} className="font-medium underline-offset-4 hover:underline">
                      {c.name}
                    </Link>
                    {c.visibility === "private" ? <LockIcon className="size-3.5 text-muted-foreground" aria-label="Private" /> : null}
                    <span className="text-xs text-muted-foreground">{c.memberCount} people</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No sub-teams.</p>
            )}
          </SectionCard>
          {team.canManage ? (
            <SectionCard title="Team settings" icon={SettingsIcon} description="Leads and admins can change these.">
              <div className="flex flex-col gap-6">
                <EditTeamForm
                  slug={slug}
                  parents={parents}
                  team={{ id: team.id, name: team.name, description: team.description, visibility: team.visibility, parentTeamId: team.parentTeamId }}
                />
                <DeleteTeamButton slug={slug} teamId={team.id} name={team.name} childCount={children.length} />
              </div>
            </SectionCard>
          ) : null}
        </div>
      </div>
    </>
  );
}

export default function TeamPage(props: PageProps<"/w/[workspace]/people/teams/[team]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Team params={props.params} />
    </Suspense>
  );
}
