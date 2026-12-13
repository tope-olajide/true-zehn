import { ColumnsIcon, DownloadIcon, InfoIcon, PlayIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeleteRecap, ReflectionEditor, RegenerateRecap, ShareRecap } from "@/components/recaps/recap-forms";
import { BigNumber, Chapters, MeasuredNote, Moments } from "@/components/recaps/recap-view";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { periodLabel } from "@/server/recaps/rules";
import { getRecap } from "@/server/recaps/service";
import { NotionExportButton } from "@/components/integrations/connector-forms";
import { notionExportReady } from "@/server/connectors/service";
import { evidenceTitles } from "@/server/recaps/view";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Recap" };

async function Recap({ params, searchParams }: { params: PageProps<"/w/[workspace]/recaps/[id]">["params"]; searchParams: PageProps<"/w/[workspace]/recaps/[id]">["searchParams"] }) {
  const [{ workspace: slug, id }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace } = await requireWorkspace(slug);
  const data = await getRecap(actor, id).catch(() => null);
  if (!data) notFound();
  const { r, isOwner } = data;
  const notionReady = isOwner ? await notionExportReady(actor).catch(() => false) : false;
  const titles = await evidenceTitles(actor, [...r.metrics.flatMap((m) => m.evidence), ...r.chapters.flatMap((c) => c.evidence), ...r.moments.map((m) => m.evidence)]);
  const message = typeof sp.m === "string" ? sp.m.slice(0, 300) : null;
  const regen = { kind: r.kind, period: r.period.kind, anchor: r.period.kind === "ytd" ? r.period.to : r.period.from, from: r.period.from, to: r.period.to, subjectType: r.subject.type, subjectId: r.subject.id ?? "", audience: r.audience === "team" && r.audienceTeamId ? `team:${r.audienceTeamId}` : r.audience };
  return (
    <article className="flex flex-col gap-8">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href={`/w/${slug}/recaps`}>Recaps</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{r.title}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <header className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {periodLabel(r.period)} ({r.period.from} to {r.period.to}) · {r.audience === "private" ? "only you" : r.audience === "team" ? "your team" : "everyone in the workspace"} · {formatDate(r.generatedAt, workspace.dateFormat, workspace.timezone, { withTime: true })}
        </p>
        <h1 className="font-serif text-display leading-tight text-balance">{r.title}</h1>
        <div className="flex flex-wrap gap-2">
          {r.kind === "contribution" ? <Badge variant="info">Contribution record · private</Badge> : null}
          {r.shareToken && isOwner ? <Badge variant="muted">Shared by link</Badge> : null}
          <Button asChild size="sm">
            <Link href={`/w/${slug}/recaps/${r.id}/story`}>
              <PlayIcon data-icon="inline-start" />
              Play story
            </Link>
          </Button>
          {isOwner ? <RegenerateRecap slug={slug} recapId={r.id} hidden={regen} /> : null}
          <Button asChild size="sm" variant="outline">
            <a href={`/api/recaps/${r.id}/pdf?w=${slug}`} download>
              <DownloadIcon data-icon="inline-start" />
              PDF
            </a>
          </Button>
          <Button asChild size="sm" variant="outline">
            <a href={`/api/recaps/${r.id}/markdown?w=${slug}`} download>
              <DownloadIcon data-icon="inline-start" />
              Markdown
            </a>
          </Button>
          {isOwner && notionReady ? <NotionExportButton slug={slug} recapId={r.id} /> : null}
          <Button asChild size="sm" variant="ghost">
            <Link href={`/w/${slug}/recaps/compare?a=${r.id}`}>
              <ColumnsIcon data-icon="inline-start" />
              Compare
            </Link>
          </Button>
          {isOwner ? <DeleteRecap slug={slug} recapId={r.id} /> : null}
        </div>
        {message ? (
          <Alert>
            <InfoIcon />
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        ) : null}
      </header>

      <section aria-label="By the numbers" className="flex flex-col gap-3">
        <h2 className="text-h3 font-semibold">By the numbers</h2>
        {r.metrics.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {r.metrics.map((m) => (
              <BigNumber key={m.key} slug={slug} m={m} titles={titles} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing was recorded in this period.</p>
        )}
      </section>

      {r.status === "insufficient" ? (
        <Alert>
          <AlertDescription>Not enough happened in this period to tell a story, so there are no chapters. Try a longer period.</AlertDescription>
        </Alert>
      ) : (
        <section aria-label="The story" className="flex flex-col gap-4">
          <h2 className="text-h3 font-semibold">The story</h2>
          <Chapters slug={slug} chapters={r.chapters} model={r.model} titles={titles} />
        </section>
      )}

      {r.moments.length ? (
        <section aria-label="Moments" className="flex flex-col gap-3">
          <h2 className="text-h3 font-semibold">Moments</h2>
          <Moments slug={slug} moments={r.moments} />
        </section>
      ) : null}

      {isOwner ? (
        <section aria-label="Share" className="flex flex-col gap-3">
          <h2 className="text-h3 font-semibold">Share</h2>
          <ShareRecap slug={slug} recapId={r.id} token={r.shareToken} isContribution={r.kind === "contribution"} />
        </section>
      ) : null}

      <section aria-label="Reflection" className="flex flex-col gap-3">
        {isOwner ? (
          <ReflectionEditor slug={slug} recapId={r.id} value={r.reflection ?? ""} />
        ) : r.reflection ? (
          <>
            <h2 className="text-h3 font-semibold">Reflection</h2>
            <p className="max-w-prose whitespace-pre-line">{r.reflection}</p>
          </>
        ) : null}
      </section>
      <MeasuredNote />
    </article>
  );
}

export default function RecapPage(props: PageProps<"/w/[workspace]/recaps/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Recap params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
