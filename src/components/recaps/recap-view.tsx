import { InfoIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { EvidenceRef, RecapChapter, RecapMetric, RecapMoment } from "@/server/db/schema/recaps";
import { change } from "@/server/recaps/rules";

const PATH: Record<EvidenceRef["type"], string> = { activity: "activity", checkin: "check-ins/team", goal: "goals", goal_update: "goals", learning: "library", memory: "memory" };
const MOMENT: Record<RecapMoment["kind"], string> = { shipped: "Shipped", decision: "Decision", goal_done: "Goal reached", goal_update: "Goal update", learning: "Learned", blocker_resolved: "Blocker cleared", memory: "Memory" };

export function evidenceHref(slug: string, e: EvidenceRef): string | null {
  // Goal updates and check-ins open their parent page; ids for those aren't page routes.
  if (e.type === "goal_update" || e.type === "checkin") return null;
  return `/w/${slug}/${PATH[e.type]}/${e.id}`;
}

/** A measured number with "How this was counted" and its evidence (UI spec §5.12). */
export function BigNumber({ slug, m, titles }: { slug: string; m: RecapMetric; titles: Map<string, string> }) {
  const c = change(m);
  return (
    <div className="flex flex-col gap-1 rounded-lg border p-4">
      <p className="font-serif text-4xl leading-none tabular-nums">{m.value}</p>
      <p className="text-sm">{m.label}</p>
      {c ? <p className="text-xs text-muted-foreground">{c}</p> : null}
      <details className="mt-1 text-xs">
        <summary className="cursor-pointer text-muted-foreground underline-offset-4 hover:underline">How this was counted</summary>
        <p className="mt-1 text-muted-foreground">{m.definition}</p>
        {m.evidence.length ? (
          <ul className="mt-1 flex flex-col gap-0.5">
            {m.evidence.slice(0, 8).map((e) => {
              const href = evidenceHref(slug, e);
              const t = titles.get(`${e.type}:${e.id}`);
              return t ? <li key={e.id}>{href ? <Link href={href} className="underline-offset-4 hover:underline">{t}</Link> : t}</li> : null;
            })}
            {m.evidence.length > 8 ? <li className="text-muted-foreground">and {m.evidence.length - 8} more</li> : null}
          </ul>
        ) : null}
      </details>
    </div>
  );
}

export function Chapters({ slug, chapters, model, titles }: { slug: string; chapters: RecapChapter[]; model: string | null; titles: Map<string, string> }) {
  return (
    <div className="flex flex-col gap-6">
      {chapters.map((c, i) => (
        <section key={i} className="flex flex-col gap-2" aria-labelledby={`ch-${i}`}>
          <h3 id={`ch-${i}`} className="font-serif text-2xl">
            {c.title}
          </h3>
          <p className="max-w-prose leading-relaxed">{c.text}</p>
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {c.author === "ai" && model ? (
              <Badge variant="ai">
                <SparklesIcon /> AI interpretation · {model}
              </Badge>
            ) : (
              <Badge variant="outline">Listed from records</Badge>
            )}
            <span>Evidence:</span>
            {c.evidence.map((e) => {
              const href = evidenceHref(slug, e);
              const t = titles.get(`${e.type}:${e.id}`);
              return t ? (
                href ? (
                  <Link key={e.id} href={href} className="underline underline-offset-4">
                    {t}
                  </Link>
                ) : (
                  <span key={e.id}>{t}</span>
                )
              ) : null;
            })}
          </p>
        </section>
      ))}
    </div>
  );
}

export function Moments({ slug, moments }: { slug: string; moments: RecapMoment[] }) {
  return (
    <ol className="flex flex-col gap-2 border-l pl-4" aria-label="Moments, oldest first">
      {moments.map((m, i) => {
        const href = evidenceHref(slug, m.evidence);
        return (
          <li key={i} className="flex flex-col text-sm">
            <span className="text-xs text-muted-foreground">
              {m.date} · {MOMENT[m.kind]}
            </span>
            {href ? (
              <Link href={href} className="underline-offset-4 hover:underline">
                {m.title}
              </Link>
            ) : (
              m.title
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function MeasuredNote() {
  return (
    <p className="flex items-start gap-2 text-xs text-muted-foreground">
      <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      Numbers are counted from TrueZehn records. Chapters marked &ldquo;AI interpretation&rdquo; are written from those numbers and moments and may only use them. Reflections are written by people.
    </p>
  );
}
