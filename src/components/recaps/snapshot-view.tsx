import { InfoIcon, SparklesIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { RecapSnapshot } from "@/server/recaps/snapshot";

/**
 * Read-only recap for the public share page (FR-059). Renders only the frozen snapshot: no
 * database, no links into the workspace. Measured numbers, AI interpretation and the human
 * reflection are styled apart (UI spec §5.12).
 */
export function SnapshotView({ s }: { s: RecapSnapshot }) {
  return (
    <article className="flex flex-col gap-10">
      <header className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {s.period.label} ({s.period.from} to {s.period.to}) · {s.workspace} · by {s.author}
        </p>
        <h1 className="font-serif text-display leading-tight text-balance">{s.title}</h1>
        {s.kind === "contribution" ? <Badge variant="info" className="self-start">Contribution record</Badge> : null}
      </header>

      <section aria-labelledby="snap-numbers" className="flex flex-col gap-3">
        <h2 id="snap-numbers" className="text-h3 font-semibold">
          By the numbers
        </h2>
        {s.numbers.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {s.numbers.map((n) => (
              <div key={n.key} className="flex flex-col gap-1 rounded-lg border p-4">
                <p className="font-serif text-4xl leading-none tabular-nums">{n.value}</p>
                <p className="text-sm">{n.label}</p>
                {n.change ? <p className="text-xs text-muted-foreground">{n.change}</p> : null}
                <details className="mt-1 text-xs">
                  <summary className="cursor-pointer text-muted-foreground underline-offset-4 hover:underline">How this was counted</summary>
                  <p className="mt-1 text-muted-foreground">{n.definition}</p>
                </details>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing was recorded in this period.</p>
        )}
      </section>

      <section aria-labelledby="snap-story" className="flex flex-col gap-4">
        <h2 id="snap-story" className="text-h3 font-semibold">
          The story
        </h2>
        {s.status === "insufficient" || !s.chapters.length ? (
          <p className="text-sm text-muted-foreground">Not enough happened in this period to tell a story.</p>
        ) : (
          s.chapters.map((c, i) => (
            <section key={i} className="flex flex-col gap-2" aria-labelledby={`snap-ch-${i}`}>
              <h3 id={`snap-ch-${i}`} className="font-serif text-2xl">
                {c.title}
              </h3>
              <p className="max-w-prose leading-relaxed">{c.text}</p>
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {c.author === "ai" && s.model ? (
                  <Badge variant="ai">
                    <SparklesIcon /> AI interpretation · {s.model}
                  </Badge>
                ) : (
                  <Badge variant="outline">Listed from records</Badge>
                )}
                {c.evidence.length ? <span>Evidence: {c.evidence.join(" · ")}</span> : null}
              </p>
            </section>
          ))
        )}
      </section>

      {s.moments.length ? (
        <section aria-labelledby="snap-moments" className="flex flex-col gap-3">
          <h2 id="snap-moments" className="text-h3 font-semibold">
            Moments
          </h2>
          <ol className="flex flex-col gap-2 border-l pl-4">
            {s.moments.map((m, i) => (
              <li key={i} className="flex flex-col text-sm">
                <span className="text-xs text-muted-foreground">
                  {m.date} · {m.kind}
                </span>
                {m.title}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {s.reflection ? (
        <figure className="flex flex-col gap-2">
          <h2 className="text-h3 font-semibold">Reflection</h2>
          <blockquote className="max-w-prose border-l-4 border-primary pl-4 whitespace-pre-line">{s.reflection}</blockquote>
          <figcaption className="text-xs text-muted-foreground">Written by {s.author}</figcaption>
        </figure>
      ) : null}

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Numbers are counted from TrueZehn records. Chapters marked &ldquo;AI interpretation&rdquo; are written from those numbers and moments and may only use them. Reflections are written by people.
      </p>
    </article>
  );
}
