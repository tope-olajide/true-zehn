import { BotIcon, BriefcaseIcon, CalendarClockIcon, ClockIcon, PencilIcon, UserRoundIcon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { RoleBadge } from "@/components/shared/role-badge";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { isWorkingNow, localTime, WEEKDAYS } from "@/lib/time";
import { getMemberProfile } from "@/server/members/service";
import { JOB_ROLES } from "@/server/members/schema";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Profile" };

function daysLabel(days: number[]): string {
  const key = [...days].sort().join(",");
  if (key === "1,2,3,4,5") return "Monday to Friday";
  if (key === "0,1,2,3,4,5,6") return "Every day";
  return days.map((d) => WEEKDAYS[d].slice(0, 3)).join(", ");
}

async function Profile({ params }: { params: PageProps<"/w/[workspace]/people/[username]">["params"] }) {
  const { workspace: slug, username } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const person = await getMemberProfile(actor, decodeURIComponent(username).toLowerCase());
  if (!person) notFound();
  const zone = person.timezone ?? workspace.timezone;
  const now = new Date();
  const isMe = person.memberId === actor.memberId;
  const working = person.workingHours ? isWorkingNow(person.workingHours, zone, now) : null;

  return (
    <>
      <header className="flex flex-wrap items-center gap-5">
        <MemberAvatar name={person.name} avatarKey={person.avatarKey} size="xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="flex flex-wrap items-center gap-3 text-h1 font-semibold tracking-tight">
            {person.name}
            {person.memberType === "agent" ? (
              <Badge variant="agent">
                <BotIcon data-icon="inline-start" aria-hidden />
                Agent
              </Badge>
            ) : null}
          </h1>
          <p className="text-muted-foreground">
            {person.username ? `@${person.username}` : null}
            {person.title ? ` · ${person.title}` : null}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <RoleBadge role={person.role} />
            {working !== null ? (
              <Badge variant={working ? "success" : "muted"}>{working ? "Working hours now" : "Outside working hours"}</Badge>
            ) : null}
          </div>
        </div>
        {isMe ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/w/${slug}/settings`}>
              <PencilIcon data-icon="inline-start" />
              Edit profile
            </Link>
          </Button>
        ) : null}
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <SectionCard title="About" icon={UserRoundIcon}>
          {person.bio ? <p className="whitespace-pre-line">{person.bio}</p> : <p className="text-sm text-muted-foreground">{isMe ? "Add a bio from Settings so teammates know what to ask you about." : "No bio yet."}</p>}
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
            <dt className="flex items-center gap-2 text-muted-foreground">
              <ClockIcon className="size-4" aria-hidden /> Local time
            </dt>
            <dd>
              {localTime(zone, now)} ({zone.replaceAll("_", " ")})
            </dd>
            {person.workingHours ? (
              <>
                <dt className="flex items-center gap-2 text-muted-foreground">
                  <CalendarClockIcon className="size-4" aria-hidden /> Working hours
                </dt>
                <dd>
                  {person.workingHours.start}–{person.workingHours.end}, {daysLabel(person.workingHours.days)}
                </dd>
              </>
            ) : null}
            {person.jobRole ? (
              <>
                <dt className="flex items-center gap-2 text-muted-foreground">
                  <BriefcaseIcon className="size-4" aria-hidden /> Works in
                </dt>
                <dd>{JOB_ROLES[person.jobRole as keyof typeof JOB_ROLES] ?? person.jobRole}</dd>
              </>
            ) : null}
            {person.manager ? (
              <>
                <dt className="flex items-center gap-2 text-muted-foreground">
                  <UserRoundIcon className="size-4" aria-hidden /> Manager
                </dt>
                <dd>
                  {person.manager.username ? (
                    <Link href={`/w/${slug}/people/${person.manager.username}`} className="underline-offset-4 hover:underline">
                      {person.manager.name}
                    </Link>
                  ) : (
                    person.manager.name
                  )}
                </dd>
              </>
            ) : null}
          </dl>
        </SectionCard>
        <SectionCard title="Teams" icon={UsersIcon}>
          {person.teams.length ? (
            <ul className="flex flex-col gap-2">
              {person.teams.map((t) => (
                <li key={t.id} className="flex items-center gap-2">
                  <Link href={`/w/${slug}/people/teams/${t.slug}`} className="font-medium underline-offset-4 hover:underline">
                    {t.name}
                  </Link>
                  {t.role === "lead" ? <Badge variant="secondary">Lead</Badge> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Not on any team you can see.</p>
          )}
        </SectionCard>
      </div>
    </>
  );
}

export default function ProfilePage(props: PageProps<"/w/[workspace]/people/[username]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Profile params={props.params} />
    </Suspense>
  );
}
