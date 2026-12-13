import { AlertCircleIcon, BotIcon, CalendarClockIcon, ChevronLeftIcon, ChevronRightIcon, MessageSquareTextIcon, SparklesIcon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HighlightsButton, QuestionsManager, ScheduleForm } from "@/components/checkins/team-tools";
import { AiLabel } from "@/components/shared/ai-label";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { getHighlights } from "@/server/checkins/ai-service";
import { STATE_LABELS, type DayState } from "@/server/checkins/rules";
import { actorToday, myTeamsWithSchedule, teamDay } from "@/server/checkins/service";
import { requireWorkspace } from "@/server/workspaces/context";
import { ReactionBar } from "@/components/collaboration/discussion-client";
import { can } from "@/server/authz/policy";
import { discussionSummaries } from "@/server/collaboration/service";

export const metadata: Metadata = { title: "Team check-ins" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const stateVariant: Record<DayState, "success" | "muted" | "attention" | "outline"> = {
  submitted: "success",
  not_working: "muted",
  snoozed: "muted",
  late: "attention",
  due: "outline",
  on_leave: "muted",
  holiday: "muted",
  not_scheduled: "muted",
};

function shift(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function TeamCheckins({ params, searchParams }: { params: PageProps<"/w/[workspace]/check-ins/team">["params"]; searchParams: PageProps<"/w/[workspace]/check-ins/team">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace } = await requireWorkspace(slug);
  const [{ today, tz }, mine] = await Promise.all([actorToday(actor), myTeamsWithSchedule(actor)]);
  const teamId = typeof sp.team === "string" ? sp.team : mine[0]?.id;
  if (!teamId) notFound();
  const date = typeof sp.date === "string" && DATE.test(sp.date) && sp.date <= today ? sp.date : today;
  const [day, highlights] = await Promise.all([teamDay(actor, teamId, date, tz), getHighlights(teamId, date)]);
  if (!day) notFound();
  const fmt = (d: string) => formatDate(`${d}T12:00:00Z`, workspace.dateFormat, "UTC");
  const href = (t: string, d: string) => `/w/${slug}/check-ins/team?team=${t}${d !== today ? `&date=${d}` : ""}`;
  const nameOf = new Map(day.people.map((p) => [p.memberId, p.name]));
  const blockers = day.people.flatMap((p) => (p.checkin?.blockers ?? []).map((b) => ({ who: p.name, checkinId: p.checkin!.id, ...b })));
  const submitted = day.people.filter((p) => p.checkin);
  const activeQuestions = day.questions.filter((q) => !q.archivedAt);
  const talk = await discussionSummaries(actor, "checkin", submitted.map((p) => p.checkin!.id));
  const canWrite = can(actor.role, "content.write");

  return (
    <>
      <PageHeader
        title={`${day.team.name} check-ins`}
        description={`${fmt(date)} · ${submitted.length} of ${day.people.length} checked in. Original words are shown as written; private reflections are never shown here.`}
        actions={
          <div className="flex items-center gap-1">
            <Button asChild variant="ghost" size="icon-sm" aria-label="Previous day">
              <Link href={href(teamId, shift(date, -1))}>
                <ChevronLeftIcon />
              </Link>
            </Button>
            {date < today ? (
              <Button asChild variant="ghost" size="icon-sm" aria-label="Next day">
                <Link href={href(teamId, shift(date, 1))}>
                  <ChevronRightIcon />
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <Link href={`/w/${slug}/check-ins`}>My check-in</Link>
            </Button>
          </div>
        }
      />
      {mine.length > 1 ? (
        <nav aria-label="Teams" className="flex flex-wrap gap-1">
          {mine.map((t) => (
            <Button key={t.id} asChild size="sm" variant={t.id === teamId ? "secondary" : "ghost"}>
              <Link href={href(t.id, date)} aria-current={t.id === teamId ? "page" : undefined}>
                {t.name}
              </Link>
            </Button>
          ))}
        </nav>
      ) : null}

      <SectionCard
        title="Team highlights"
        icon={SparklesIcon}
        description="A short summary of today's shared check-ins. Each point links to the check-ins it came from."
        action={day.team.myRole && submitted.length ? <HighlightsButton slug={slug} teamId={teamId} date={date} label={highlights ? "Refresh highlights" : "Write highlights"} /> : undefined}
      >
        {highlights ? (
          <div className="flex flex-col gap-2">
            <ul className="flex flex-col gap-1.5">
              {highlights.points.map((p, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-2">
                  <span>{p.text}</span>
                  {p.checkinIds.map((id) => {
                    const person = day.people.find((x) => x.checkin?.id === id);
                    return person ? (
                      <a key={id} href={`#checkin-${id}`} className="text-xs text-primary underline-offset-4 hover:underline">
                        {person.name}
                      </a>
                    ) : null;
                  })}
                </li>
              ))}
            </ul>
            {highlights.model ? <AiLabel model={highlights.model} generatedAt={highlights.generatedAt} when={formatDate(highlights.generatedAt, workspace.dateFormat, tz, { withTime: true })} /> : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{submitted.length ? "No highlights yet for this day." : "Highlights appear once people check in."}</p>
        )}
      </SectionCard>

      {blockers.length ? (
        <SectionCard title="Blockers" icon={AlertCircleIcon} description="Grouped from today's check-ins. Each one is also in the Morning Brief of the person it waits on.">
          <ul className="flex flex-col gap-2">
            {blockers.map((b, i) => (
              <li key={i} className="text-sm">
                <a href={`#checkin-${b.checkinId}`} className="font-medium underline-offset-4 hover:underline">
                  {b.who}
                </a>
                : {b.text}
                {b.waitingOnMemberId ? <span className="text-muted-foreground"> · waiting on {nameOf.get(b.waitingOnMemberId) ?? "someone outside this team"}</span> : null}
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}

      <SectionCard title="Check-ins" icon={MessageSquareTextIcon}>
        <ul className="flex flex-col divide-y">
          {day.people.map((p) => (
            <li key={p.memberId} id={p.checkin ? `checkin-${p.checkin.id}` : undefined} className="flex scroll-mt-20 flex-col gap-2 py-3">
              <div className="flex flex-wrap items-center gap-2">
                {p.username ? (
                  <Link href={`/w/${slug}/people/${p.username}`} className="font-medium underline-offset-4 hover:underline">
                    {p.name}
                  </Link>
                ) : (
                  <span className="font-medium">{p.name}</span>
                )}
                {p.isAgent ? (
                  <Badge variant="agent">
                    <BotIcon data-icon="inline-start" aria-hidden />
                    Agent
                  </Badge>
                ) : null}
                <Badge variant={stateVariant[p.state]}>{STATE_LABELS[p.state]}</Badge>
              </div>
              {p.checkin ? (
                <dl className="grid gap-2 text-sm sm:grid-cols-[8rem_1fr]">
                  {p.checkin.progress ? (
                    <>
                      <dt className="text-muted-foreground">Done</dt>
                      <dd className="whitespace-pre-line">{p.checkin.progress}</dd>
                    </>
                  ) : null}
                  {p.planItems.length ? (
                    <>
                      <dt className="text-muted-foreground">Plan</dt>
                      <dd>
                        <ul className="list-disc pl-5">
                          {p.planItems.map((it, i) => (
                            <li key={i}>
                              {it.text}
                              {it.carried ? <span className="text-muted-foreground"> (carried over)</span> : null}
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </>
                  ) : null}
                  {p.checkin.blockers.length ? (
                    <>
                      <dt className="text-muted-foreground">Blockers</dt>
                      <dd>{p.checkin.blockers.map((b) => b.text).join("; ")}</dd>
                    </>
                  ) : null}
                  {p.checkin.learning ? (
                    <>
                      <dt className="text-muted-foreground">Learned</dt>
                      <dd className="whitespace-pre-line">{p.checkin.learning}</dd>
                    </>
                  ) : null}
                  {p.answers.map((a) => (
                    <div key={a.questionId} className="contents">
                      <dt className="text-muted-foreground">{day.questions.find((q) => q.id === a.questionId)?.text}</dt>
                      <dd className="whitespace-pre-line">{a.answer}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {p.checkin ? (
                <div className="flex flex-wrap items-center gap-2">
                  <ReactionBar slug={slug} targetType="checkin" targetId={p.checkin.id} summaries={talk.get(p.checkin.id)?.reactions ?? []} canReact={canWrite} label={`${p.name}'s check-in`} />
                  <Link href={`/w/${slug}/discuss/checkin/${p.checkin.id}`} className="text-xs text-muted-foreground underline-offset-4 hover:underline">
                    {talk.get(p.checkin.id)?.comments ? `Comments (${talk.get(p.checkin.id)!.comments})` : "Comment"}
                    <span className="sr-only"> on {p.name}&apos;s check-in</span>
                  </Link>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </SectionCard>

      {day.team.canManage ? (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <SectionCard title="Team questions" icon={UsersIcon} description="Shown to everyone on the team when they check in.">
            <QuestionsManager slug={slug} teamId={teamId} questions={activeQuestions} />
          </SectionCard>
          <SectionCard title="Schedule" icon={CalendarClockIcon} description="Holidays (Settings → Workspace) and people's time off are skipped automatically.">
            <ScheduleForm slug={slug} teamId={teamId} days={day.team.checkinDays} dueTime={day.team.checkinDueTime} />
          </SectionCard>
        </div>
      ) : null}
    </>
  );
}

export default function TeamCheckinsPage(props: PageProps<"/w/[workspace]/check-ins/team">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TeamCheckins params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
