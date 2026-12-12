import { ActivityIcon, AlertCircleIcon, CalendarCheckIcon, ListTodoIcon, MoveRightIcon, TargetIcon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BriefItemList, FocusList, type BriefItemView } from "@/components/brief/brief-items";
import { LogWorkButton } from "@/components/brief/log-work-button";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { formatDate, zonedDate } from "@/lib/time";
import { briefData } from "@/server/activity/service";
import { can } from "@/server/authz/policy";
import { buildBrief, movedWindowStart, type BriefItem } from "@/server/brief/rules";
import { getMyProfile } from "@/server/members/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Morning Brief" };

function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

async function Brief({ params }: { params: PageProps<"/w/[workspace]/today">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace, user } = await requireWorkspace(slug);
  const profile = await getMyProfile(actor);
  const tz = profile?.timezone ?? workspace.timezone;
  const now = new Date();
  const windowStart = movedWindowStart(now, tz, profile?.workingHours?.days ?? [1, 2, 3, 4, 5]);
  const data = await briefData(actor, windowStart);
  const brief = buildBrief({ now, viewer: { memberId: actor.memberId, teamIds: new Set(data.teams.map((t) => t.id)) }, windowStart, activities: data.activities, states: data.states, myTeams: data.teams });
  const dates = { format: workspace.dateFormat, timeZone: tz };
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hour12: false }).format(now)) % 24;
  const local = zonedDate(now, tz);

  const view = (i: BriefItem): BriefItemView => {
    const a = i.activity;
    const where = [a.teamName, a.projectName].filter(Boolean).join(" · ");
    return {
      id: a.id,
      kind: a.kind,
      title: a.title,
      meta: [a.actorMemberId === actor.memberId ? "You" : a.actorName, where].filter(Boolean).join(" · "),
      when: formatDate(a.occurredAt, dates.format, tz, { withTime: true }),
      whenIso: a.occurredAt.toISOString(),
      reason: i.reason,
      reviewed: i.reviewed,
    };
  };
  const canWrite = can(actor.role, "content.write");

  return (
    <>
      <header className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          {greeting(hour)}, {user.name.split(/\s+/)[0]} · {formatDate(new Date(Date.UTC(local.y, local.m - 1, local.d, 12)), workspace.dateFormat, "UTC")} · {workspace.name}
        </p>
        <h1 className="font-serif text-display leading-tight text-balance">{brief.headline}</h1>
        {brief.keyPoints.length ? (
          <ul className="flex list-disc flex-col gap-1 pl-5 text-muted-foreground" aria-label="Key points">
            {brief.keyPoints.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : null}
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="outline">Built from your workspace records</Badge>
          Covers work since {formatDate(windowStart, dates.format, tz, { withTime: true })} ({tz.replaceAll("_", " ")}). Updated{" "}
          {formatDate(now, dates.format, tz, { withTime: true })}.
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-6">
          <SectionCard title="Your attention" icon={AlertCircleIcon} description="Blockers waiting on you and open blockers in your teams.">
            <BriefItemList slug={slug} dates={dates} items={brief.attention.map(view)} empty="Nothing is waiting on you." />
          </SectionCard>
          <SectionCard title="What moved" icon={ActivityIcon} description="Shipped work, decisions and progress since your last working day." action={canWrite ? <LogWorkButton /> : undefined}>
            <BriefItemList
              slug={slug}
              dates={dates}
              items={brief.moved.map(view)}
              empty={canWrite ? "Nothing logged since your last working day. Use Log work to record what moved." : "Nothing logged since your last working day."}
            />
          </SectionCard>
          <SectionCard title="What's next" icon={MoveRightIcon} description="Plans your teammates shared.">
            <BriefItemList slug={slug} dates={dates} items={brief.next.map(view)} empty="No plans shared yet. Teammates can log a Plan." />
          </SectionCard>
          <SectionCard title="Action items" icon={ListTodoIcon} description="Open follow-ups you own, overdue first.">
            <BriefItemList slug={slug} dates={dates} items={brief.actions.map(view)} empty="No open action items." />
          </SectionCard>
        </div>
        <aside className="flex flex-col gap-6" aria-label="Your focus and team pulse">
          <SectionCard title="Your focus" icon={TargetIcon} description="Only you see this list.">
            <FocusList slug={slug} items={data.focus.map((f) => ({ id: f.id, text: f.text, done: Boolean(f.doneAt) }))} />
          </SectionCard>
          <SectionCard title="Team pulse" icon={UsersIcon} description="Last 7 days, team totals only.">
            {brief.pulse.length ? (
              <ul className="flex flex-col gap-3">
                {brief.pulse.map((p) => (
                  <li key={p.teamId} className="flex flex-col gap-1">
                    <span className="font-medium">{p.teamName}</span>
                    <dl className="grid grid-cols-3 gap-2 text-center">
                      {[
                        ["Shipped", p.shipped],
                        ["Open blockers", p.openBlockers],
                        ["People active", p.activePeople],
                      ].map(([label, n]) => (
                        <div key={label} className="rounded-md border p-2">
                          <dd className="text-lg font-semibold tabular-nums">{n}</dd>
                          <dt className="text-xs text-muted-foreground">{label}</dt>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <CalendarCheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                Join a team in Teams &amp; People to see its pulse.
              </p>
            )}
          </SectionCard>
        </aside>
      </div>
    </>
  );
}

export default function BriefPage(props: PageProps<"/w/[workspace]/today">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Brief params={props.params} />
    </Suspense>
  );
}
