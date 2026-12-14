import { CompassIcon, NetworkIcon, RadarIcon, SparklesIcon, UserRoundIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, Suspense } from "react";
import { OptinForm, PackButton } from "@/components/knowledge/knowledge-forms";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { myTeams } from "@/server/activity/service";
import { blockerRadar, expertiseFor, getPack, myOptin } from "@/server/knowledge/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Team knowledge" };

const TABS = [
  ["start", "Start here", CompassIcon],
  ["radar", "Blocker radar", RadarIcon],
  ["experts", "Expertise map", NetworkIcon],
] as const;

const HREF: Record<string, string> = { goal: "goals", memory: "memory", activity: "activity", learning: "library" };

async function Knowledge({ params, searchParams }: { params: PageProps<"/w/[workspace]/knowledge">["params"]; searchParams: PageProps<"/w/[workspace]/knowledge">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace } = await requireWorkspace(slug);
  const tab = TABS.find(([k]) => k === sp.tab)?.[0] ?? "start";
  const teams = await myTeams(actor);
  const fmt = (d: Date) => formatDate(d, workspace.dateFormat, workspace.timezone, { withTime: true });
  let body: React.ReactNode = null;

  if (tab === "start") {
    const teamId = typeof sp.team === "string" && teams.some((t) => t.id === sp.team) ? sp.team : null;
    const pack = await getPack(actor, teamId);
    const sections = pack.saved && !pack.stale ? pack.saved.sections : pack.sections;
    const refs = sections.flatMap((s) => s.items).map((it, i) => ({ ref: `P${i + 1}`, ...it }));
    body = (
      <div className="flex flex-col gap-6">
        <nav aria-label="Pack for" className="flex flex-wrap gap-1">
          <Button asChild size="sm" variant={teamId ? "ghost" : "secondary"}>
            <Link href={`/w/${slug}/knowledge`}>{workspace.name}</Link>
          </Button>
          {teams.map((t) => (
            <Button key={t.id} asChild size="sm" variant={teamId === t.id ? "secondary" : "ghost"}>
              <Link href={`/w/${slug}/knowledge?team=${t.id}`}>{t.name}</Link>
            </Button>
          ))}
        </nav>
        <SectionCard
          title={`Start here: ${pack.name}`}
          icon={CompassIcon}
          description="For someone new. Built only from records everyone here can see: never private ones."
          action={<PackButton slug={slug} teamId={teamId} label={pack.saved ? "Refresh the pack" : "Write the welcome with AI"} />}
        >
          {pack.saved?.intro && !pack.stale ? (
            <div className="mb-5 flex flex-col gap-2">
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="ai">
                  <SparklesIcon /> AI-written · {pack.saved.model}
                </Badge>
                {fmt(pack.saved.generatedAt)}
              </p>
              <p className="text-sm leading-relaxed">
                {pack.saved.intro.split(/(\[P\d{1,2}\])/g).map((p, i) => {
                  const m = /^\[(P\d{1,2})\]$/.exec(p);
                  if (!m) return <Fragment key={i}>{p}</Fragment>;
                  const r = refs.find((x) => x.ref === m[1]);
                  return r && r.type !== "person" ? (
                    <Link key={i} href={`/w/${slug}/${HREF[r.type]}/${r.id}`} title={r.title} className="mx-0.5 inline-flex -translate-y-0.5 rounded bg-primary/10 px-1 text-[0.7rem] font-medium text-primary hover:underline">
                      {m[1].slice(1)}
                      <span className="sr-only">: {r.title}</span>
                    </Link>
                  ) : null;
                })}
              </p>
            </div>
          ) : pack.saved && pack.stale ? (
            <p className="mb-4 text-xs text-muted-foreground">Things changed since the welcome was written. Refresh it to include them.</p>
          ) : null}
          {sections.length ? (
            <div className="grid gap-5 md:grid-cols-2">
              {sections.map((s) => (
                <div key={s.key} className="flex flex-col gap-2">
                  <h3 className="text-sm font-semibold">{s.title}</h3>
                  <ul className="flex flex-col gap-1.5 text-sm">
                    {s.items.map((it) => (
                      <li key={`${it.type}-${it.id}`}>
                        {it.type === "person" ? (
                          <span className="flex items-center gap-1.5">
                            <UserRoundIcon className="size-3.5 text-muted-foreground" aria-hidden />
                            {it.title}
                          </span>
                        ) : (
                          <Link href={`/w/${slug}/${HREF[it.type]}/${it.id}`} className="underline-offset-4 hover:underline">
                            {it.title}
                          </Link>
                        )}
                        {it.detail ? <span className="block text-xs text-muted-foreground">{it.detail}</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing shared yet. As the team records goals, decisions, processes and reading, they appear here.</p>
          )}
        </SectionCard>
      </div>
    );
  } else if (tab === "radar") {
    const r = await blockerRadar(actor);
    body = (
      <div className="flex flex-col gap-6">
        <dl className="grid grid-cols-3 gap-3 sm:max-w-md">
          {(
            [
              ["Under 2 days", r.counts.fresh, "muted"],
              ["2 to 5 days", r.counts.stale, "attention"],
              ["Over 5 days", r.counts.stuck, "destructive"],
            ] as const
          ).map(([l, n]) => (
            <div key={l} className="flex flex-col-reverse rounded-md border p-3 text-center">
              <dt className="text-xs text-muted-foreground">{l}</dt>
              <dd className="text-xl font-semibold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
        {r.bottlenecks.length ? (
          <SectionCard title="Many people waiting on one person" icon={RadarIcon} description="A prompt to help or re-plan, not a score.">
            <ul className="flex flex-col gap-1 text-sm">
              {r.bottlenecks.map((b) => (
                <li key={b.memberId}>
                  {b.people} people are waiting on {b.name} ({b.blockers} {b.blockers === 1 ? "blocker" : "blockers"})
                </li>
              ))}
            </ul>
          </SectionCard>
        ) : null}
        <SectionCard title="Open blockers" icon={RadarIcon} description="Oldest first. Only blockers you can see.">
          {r.rows.length ? (
            <ul className="flex flex-col divide-y">
              {r.rows.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <Badge variant={b.bucket === "stuck" ? "destructive" : b.bucket === "stale" ? "attention" : "muted"}>{b.days === 0 ? "today" : `${b.days} d`}</Badge>
                  <Link href={`/w/${slug}/activity/${b.id}`} className="min-w-48 flex-1 underline-offset-4 hover:underline">
                    {b.title}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {b.actorName}
                    {b.assigneeName ? ` → waiting on ${b.assigneeName}` : ""}
                    {b.teamName ? ` · ${b.teamName}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No open blockers. Nice.</p>
          )}
        </SectionCard>
      </div>
    );
  } else {
    const [map, mine] = await Promise.all([expertiseFor(actor), myOptin(actor)]);
    body = (
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <SectionCard title="Who knows what" icon={NetworkIcon} description="Only people who joined the map appear. Based on what they shared, never private records.">
          {map.topics.length ? (
            <ul className="flex flex-col divide-y">
              {map.topics.slice(0, 60).map((t) => (
                <li key={t.topic} className="flex flex-wrap items-baseline gap-2 py-2 text-sm">
                  <span className="w-40 shrink-0 font-medium">#{t.topic}</span>
                  <span className="flex flex-wrap gap-x-3 gap-y-1">
                    {t.people.map((p) => {
                      const u = map.people.get(p.memberId)?.username;
                      return u ? (
                        <Link key={p.memberId} href={`/w/${slug}/people/${u}`} className="underline-offset-4 hover:underline">
                          {p.name}
                        </Link>
                      ) : (
                        <span key={p.memberId}>{p.name}</span>
                      );
                    })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nobody has joined yet. Join on the right to be the first.</p>
          )}
        </SectionCard>
        <SectionCard title="You on the map" icon={UserRoundIcon} description={mine ? "You're on the map." : "Off by default. Join if you'd like teammates to find you."}>
          <OptinForm slug={slug} on={Boolean(mine)} skills={mine?.skills ?? []} />
        </SectionCard>
      </div>
    );
  }

  return (
    <>
      <PageHeader title="Team knowledge" description="A welcome pack for newcomers, the team's open blockers, and who can help with what." />
      <nav aria-label="Team knowledge" className="flex flex-wrap gap-1">
        {TABS.map(([k, l, Icon]) => (
          <Button key={k} asChild size="sm" variant={tab === k ? "secondary" : "ghost"}>
            <Link href={`/w/${slug}/knowledge${k === "start" ? "" : `?tab=${k}`}`} aria-current={tab === k ? "page" : undefined}>
              <Icon data-icon="inline-start" />
              {l}
            </Link>
          </Button>
        ))}
      </nav>
      {body}
    </>
  );
}

export default function KnowledgePage(props: PageProps<"/w/[workspace]/knowledge">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Knowledge params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
