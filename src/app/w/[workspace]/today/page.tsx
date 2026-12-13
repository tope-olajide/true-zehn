import { LightbulbIcon, RepeatIcon, BookOpenIcon, FlagIcon, ActivityIcon, AlertCircleIcon, CalendarCheckIcon, HistoryIcon, InfoIcon, ListTodoIcon, MoveRightIcon, PlaneLandingIcon, TargetIcon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BriefItemList, FocusList } from "@/components/brief/brief-items";
import { ListenControl, MarkViewed, RegenerateButton, SixtySecondMode, type ModeItem } from "@/components/brief/brief-controls";
import { KeyPoints } from "@/components/brief/key-points";
import { LogWorkButton } from "@/components/brief/log-work-button";
import { AiLabel } from "@/components/shared/ai-label";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { can } from "@/server/authz/policy";
import { briefHistory, computeBrief, getSavedBrief, type BriefSnapshot } from "@/server/brief/service";
import { requireWorkspace } from "@/server/workspaces/context";
import { GoalProgress, GoalStatusBadge, RiskFlag } from "@/components/goals/goal-bits";
import { myGoalsStrip, type GoalListRow } from "@/server/goals/service";
import { readingNow } from "@/server/library/service";
import { standingForBrief } from "@/server/standing/service";
import { discoveriesFor, phraseMissing } from "@/server/knowledge/service";
import { DiscoveryCard, type DiscoveryCardData } from "@/components/knowledge/knowledge-forms";
import { after } from "next/server";

export const metadata: Metadata = { title: "Morning Brief" };

const SCOPE = /^(me|team:[0-9a-f-]{36})$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function Sections({ slug, snap, dates, canWrite, pulse, focus, readOnly, goals, today, meId, reading, standing, discoveries }: {
  discoveries: DiscoveryCardData[] | null;
  standing: { id: string; questionId: string; question: string; text: string; diff: { first: boolean; added: string[]; removed: number } }[] | null;
  reading: { id: string; title: string }[] | null;
  goals: GoalListRow[] | null;
  today: string;
  meId: string;
  slug: string;
  snap: BriefSnapshot;
  dates: { format: string; timeZone: string };
  canWrite: boolean;
  pulse: BriefSnapshot["pulse"];
  focus: { id: string; text: string; done: boolean }[] | null;
  readOnly: boolean;
}) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-6">
        {discoveries?.length ? (
          <SectionCard title="Worth knowing" icon={LightbulbIcon} description="Spotted in your team's records. Dismiss any that don't help.">
            <ul className="flex flex-col gap-2">
              {discoveries.map((d) => (
                <DiscoveryCard key={d.key} slug={slug} d={d} />
              ))}
            </ul>
          </SectionCard>
        ) : null}
        <SectionCard title="Your attention" icon={AlertCircleIcon} description="Blockers waiting on you and open blockers in your teams.">
          <BriefItemList slug={slug} dates={dates} readOnly={readOnly} items={snap.attention} empty="Nothing is waiting on you." />
        </SectionCard>
        <SectionCard title="What moved" icon={ActivityIcon} description="Shipped work, decisions and progress since your last working day." action={canWrite && !readOnly ? <LogWorkButton /> : undefined}>
          <BriefItemList slug={slug} dates={dates} readOnly={readOnly} items={snap.moved} empty={canWrite ? "Nothing logged in this window. Use Log work to record what moved." : "Nothing logged in this window."} />
        </SectionCard>
        <SectionCard title="What's next" icon={MoveRightIcon} description="Plans your teammates shared.">
          <BriefItemList slug={slug} dates={dates} readOnly={readOnly} items={snap.next} empty="No plans shared yet. Teammates can log a Plan." />
        </SectionCard>
        {standing?.length ? (
          <SectionCard title="Standing answers" icon={RepeatIcon} description="Your standing questions, latest answers from the past week." action={<Button asChild variant="ghost" size="sm"><Link href={`/w/${slug}/questions`}>All questions</Link></Button>}>
            <ul className="flex flex-col gap-4">
              {standing.map((s) => (
                <li key={s.id} className="flex flex-col gap-1">
                  <Link href={`/w/${slug}/questions/${s.questionId}`} className="text-sm font-medium underline-offset-4 hover:underline">{s.question}</Link>
                  <p className="line-clamp-3 text-sm text-muted-foreground">{s.text.replace(/\[S\d{1,2}\]/g, "")}</p>
                  {!s.diff.first ? <p className="text-xs text-muted-foreground">{s.diff.added.length ? `${s.diff.added.length} new since the previous answer` : "Nothing new since the previous answer"}</p> : null}
                </li>
              ))}
            </ul>
          </SectionCard>
        ) : null}
        <SectionCard title="Action items" icon={ListTodoIcon} description="Open follow-ups, overdue first.">
          <BriefItemList slug={slug} dates={dates} readOnly={readOnly} items={snap.actions} empty="No open action items." />
        </SectionCard>
      </div>
      <aside className="flex flex-col gap-6" aria-label="Your goals, focus and team pulse">
        {goals ? (
          <SectionCard title="Your goals" icon={FlagIcon} description="Goals you own, contribute to or follow." action={<Button asChild variant="ghost" size="sm"><Link href={`/w/${slug}/goals`}>All goals</Link></Button>}>
            {goals.length ? (
              <ul className="flex flex-col gap-3">
                {goals.map((g) => (
                  <li key={g.id} className="flex flex-col gap-1">
                    <Link href={`/w/${slug}/goals/${g.id}`} className="text-sm font-medium underline-offset-4 hover:underline">{g.title}</Link>
                    <GoalProgress value={g.progress} label={g.title} />
                    <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <GoalStatusBadge status={g.status} />
                      <RiskFlag risk={g.risk} compact />
                      {g.nextUpdateDue && g.nextUpdateDue <= today && g.ownerMemberId === meId ? <Link href={`/w/${slug}/goals/${g.id}#update`} className="font-medium text-primary underline-offset-4 hover:underline">Update due</Link> : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No goals yet. <Link href={`/w/${slug}/goals/new`} className="underline underline-offset-4">Add one</Link> to see its progress here.</p>
            )}
          </SectionCard>
        ) : null}
        {reading?.length ? (
          <SectionCard title="Continue reading" icon={BookOpenIcon} action={<Button asChild variant="ghost" size="sm"><Link href={`/w/${slug}/library?view=reading`}>Library</Link></Button>}>
            <ul className="flex flex-col gap-2">
              {reading.map((r) => (
                <li key={r.id}>
                  <Link href={`/w/${slug}/library/${r.id}`} className="text-sm underline-offset-4 hover:underline">{r.title}</Link>
                </li>
              ))}
            </ul>
          </SectionCard>
        ) : null}
        {focus ? (
          <SectionCard title="Your focus" icon={TargetIcon} description="Only you see this list.">
            <FocusList slug={slug} items={focus} />
          </SectionCard>
        ) : null}
        <SectionCard title="Team pulse" icon={UsersIcon} description="Last 7 days, team totals only.">
          {pulse.length ? (
            <ul className="flex flex-col gap-3">
              {pulse.map((p) => (
                <li key={p.teamId} className="flex flex-col gap-1">
                  <span className="font-medium">{p.teamName}</span>
                  <dl className="grid grid-cols-3 gap-2 text-center">
                    {(
                      [
                        ["Shipped", p.shipped],
                        ["Open blockers", p.openBlockers],
                        ["People active", p.activePeople],
                      ] as const
                    ).map(([label, n]) => (
                      <div key={label} className="flex flex-col-reverse rounded-md border p-2">
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="text-lg font-semibold tabular-nums">{n}</dd>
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
  );
}

async function Brief({ params, searchParams }: { params: PageProps<"/w/[workspace]/today">["params"]; searchParams: PageProps<"/w/[workspace]/today">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace, user } = await requireWorkspace(slug);
  const scopeKey = typeof sp.scope === "string" && SCOPE.test(sp.scope) ? sp.scope : "me";
  const live = await computeBrief(actor, workspace, scopeKey);
  if (!live) {
    return <Alert><InfoIcon /><AlertTitle>Team brief unavailable</AlertTitle><AlertDescription>You can only open briefs for teams you&apos;re on.</AlertDescription></Alert>;
  }
  const requestedDate = typeof sp.date === "string" && DATE.test(sp.date) && sp.date < live.today ? sp.date : null;
  const [saved, history, goals, reading, standing, discoveries] = await Promise.all([getSavedBrief(actor, scopeKey, requestedDate ?? live.today), briefHistory(actor, scopeKey), myGoalsStrip(actor), readingNow(actor), standingForBrief(actor), discoveriesFor(actor).catch(() => [])]);
  // phraseDiscovery runs after the response, so the brief never waits on it.
  if (discoveries.some((d) => !d.model)) after(() => phraseMissing(actor, { id: user.id, isOwner: user.instanceRole === "owner" }, discoveries));
  const dates = live.dates;
  const tz = live.tz;
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hour12: false }).format(now)) % 24;
  const canWrite = can(actor.role, "content.write");
  const base = `/w/${slug}/today`;
  const scopeHref = (key: string, date?: string) => `${base}?${new URLSearchParams({ ...(key !== "me" ? { scope: key } : {}), ...(date ? { date } : {}) })}`;

  // A past date shows its saved snapshot, unchanged.
  const isPast = requestedDate !== null;
  const snap: BriefSnapshot | null = isPast ? ((saved?.snapshot as unknown as BriefSnapshot) ?? null) : live.snapshot;
  const stale = !isPast && saved !== null && saved.inputHash !== live.inputHash;
  const headline = saved && (isPast || !stale) ? saved.headline : live.brief.headline;
  const points = saved && (isPast || !stale) ? saved.keyPoints : null;
  const showAi = saved?.source === "ai" && (isPast || !stale);
  const all = snap ? [...snap.attention.map((i) => ["Your attention", i] as const), ...snap.moved.map((i) => ["What moved", i] as const), ...snap.next.map((i) => ["What's next", i] as const), ...snap.actions.map((i) => ["Action items", i] as const)] : [];
  const modeItems: ModeItem[] = all.map(([section, i]) => ({ id: i.id, section, kind: i.kind, title: i.title, meta: i.meta, reason: i.reason }));
  const listenText = [headline, ...(points ?? live.brief.keyPoints.map((t) => ({ text: t }))).map((p) => p.text), ...modeItems.slice(0, 10).map((m) => `${m.section}: ${m.title}.`)].join(" ");
  const label = live.scope.teamId ? `${live.scope.label} team` : "For me";

  return (
    <>
      {!isPast && saved && !saved.viewedAt ? <MarkViewed slug={slug} scopeKey={scopeKey} date={live.today} /> : null}
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {greeting(hour)}, {user.name.split(/\s+/)[0]} · {formatDate(`${requestedDate ?? live.today}T12:00:00Z`, workspace.dateFormat, "UTC")} · {workspace.name}
          </p>
          <nav aria-label="Brief scope" className="flex flex-wrap gap-1">
            <Button asChild size="sm" variant={scopeKey === "me" ? "secondary" : "ghost"}>
              <Link href={scopeHref("me")} aria-current={scopeKey === "me" ? "page" : undefined}>For me</Link>
            </Button>
            {live.teams.map((t) => (
              <Button key={t.id} asChild size="sm" variant={scopeKey === `team:${t.id}` ? "secondary" : "ghost"}>
                <Link href={scopeHref(`team:${t.id}`)} aria-current={scopeKey === `team:${t.id}` ? "page" : undefined}>{t.name}</Link>
              </Button>
            ))}
          </nav>
        </div>
        {isPast ? (
          <Alert>
            <HistoryIcon />
            <AlertTitle>Saved brief from {formatDate(`${requestedDate}T12:00:00Z`, workspace.dateFormat, "UTC")}</AlertTitle>
            <AlertDescription>
              Past briefs don&apos;t change. <Link className="underline underline-offset-4" href={scopeHref(scopeKey)}>Back to today</Link>
            </AlertDescription>
          </Alert>
        ) : null}
        {!isPast && live.snapshot.away ? (
          <Alert>
            <PlaneLandingIcon />
            <AlertTitle>Since you were away</AlertTitle>
            <AlertDescription>This brief covers everything since {formatDate(`${live.snapshot.away}T12:00:00Z`, workspace.dateFormat, "UTC")}, so you can catch up in one go.</AlertDescription>
          </Alert>
        ) : null}
        <h1 className="font-serif text-display leading-tight text-balance">{headline}</h1>
        {points ? <KeyPoints slug={slug} points={points} dates={dates} /> : live.brief.keyPoints.length ? (
          <ul className="flex list-disc flex-col gap-1 pl-5 text-muted-foreground" aria-label="Key points">
            {live.brief.keyPoints.map((p) => <li key={p}>{p}</li>)}
          </ul>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {showAi && saved?.model ? (
            <AiLabel model={saved.model} generatedAt={saved.generatedAt} when={formatDate(saved.generatedAt, dates.format, tz, { withTime: true })} />
          ) : (
            <Badge variant="outline">Built from your workspace records</Badge>
          )}
          <span>
            {label} · covers work since {formatDate(isPast && snap ? snap.windowStart : live.snapshot.windowStart, dates.format, tz, { withTime: true })}
            {saved ? ` · summary from ${formatDate(saved.generatedAt, dates.format, tz, { withTime: true })}` : ""}
          </span>
        </div>
        {!isPast && saved?.fallbackReason && !stale ? <p className="text-xs text-muted-foreground">{saved.fallbackReason}</p> : null}
        {stale ? <p className="text-sm text-muted-foreground">New activity since the last summary. Regenerate to include it.</p> : null}
        {!isPast ? (
          <div className="flex flex-wrap items-center gap-2">
            <RegenerateButton slug={slug} scopeKey={scopeKey} auto={saved === null && live.packet.entries.length > 0} />
            <SixtySecondMode slug={slug} scopeKey={scopeKey} date={live.today} headline={headline} items={modeItems} />
            <ListenControl text={listenText} />
          </div>
        ) : null}
      </header>

      {snap ? (
        <Sections slug={slug} snap={snap} dates={dates} canWrite={canWrite} pulse={snap.pulse} focus={isPast || live.scope.teamId ? null : live.focus.map((f) => ({ id: f.id, text: f.text, done: Boolean(f.doneAt) }))} readOnly={isPast} goals={isPast || live.scope.teamId ? null : goals} today={live.today} meId={actor.memberId} reading={isPast || live.scope.teamId ? null : reading} standing={isPast || live.scope.teamId ? null : standing} discoveries={isPast || live.scope.teamId ? null : discoveries} />
      ) : (
        <p className="text-sm text-muted-foreground">No brief was saved for that day.</p>
      )}

      {history.length ? (
        <SectionCard title="Earlier briefs" icon={HistoryIcon} description="Saved once a day. Open one to see it exactly as it was.">
          <ul className="flex flex-wrap gap-2">
            {history.map((h) => (
              <li key={h.briefDate}>
                <Button asChild size="sm" variant={h.briefDate === (requestedDate ?? live.today) ? "secondary" : "outline"}>
                  <Link href={h.briefDate === live.today ? scopeHref(scopeKey) : scopeHref(scopeKey, h.briefDate)}>
                    {formatDate(`${h.briefDate}T12:00:00Z`, workspace.dateFormat, "UTC")}
                    {h.source === "ai" ? <span className="sr-only"> (AI summary)</span> : null}
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}
    </>
  );
}

export default function BriefPage(props: PageProps<"/w/[workspace]/today">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Brief params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
