import { SearchIcon, SparklesIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { sourceTypes, type SourceType } from "@/server/db/schema/ask";
import { keywords, TYPE_LABELS } from "@/server/ask/rules";
import { searchAll } from "@/server/ask/search";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Search" };

/** Full-text search across work, check-ins, goals, the Library and Memory (FR-052). */
async function Search({ params, searchParams }: { params: PageProps<"/w/[workspace]/search">["params"]; searchParams: PageProps<"/w/[workspace]/search">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor } = await requireWorkspace(slug);
  const q = typeof sp.q === "string" ? sp.q.slice(0, 200) : "";
  const type = typeof sp.type === "string" && (sourceTypes as readonly string[]).includes(sp.type) ? (sp.type as SourceType) : null;
  const terms = q.trim().split(/\s+/).length <= 2 ? q.trim().toLowerCase().split(/\s+/).filter((w) => w.length > 1) : keywords(q);
  const { sources } = terms.length ? await searchAll(actor, { terms, from: null, to: null, types: type ? [type] : [], teamId: null, projectId: null, source: null, actorType: null, planner: "rules" }, type ? 40 : 10) : { sources: [] };
  return (
    <>
      <PageHeader title="Search" description="Everything you can see: work, check-ins, goals and updates, the Library and Memory." />
      <form role="search" action={`/w/${slug}/search`} className="flex flex-wrap items-end gap-2">
        <Input name="q" defaultValue={q} placeholder="Search everything" aria-label="Search everything" className="max-w-96" autoFocus />
        <NativeSelect name="type" defaultValue={type ?? ""} aria-label="Look in" size="sm">
          <NativeSelectOption value="">Everything</NativeSelectOption>
          {sourceTypes.map((t) => (
            <NativeSelectOption key={t} value={t}>
              {TYPE_LABELS[t]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button type="submit" size="sm" variant="outline">
          <SearchIcon data-icon="inline-start" />
          Search
        </Button>
        {q ? (
          <Button asChild size="sm" variant="ghost">
            <Link href={`/w/${slug}/ask`}>
              <SparklesIcon data-icon="inline-start" />
              Ask Zehn instead
            </Link>
          </Button>
        ) : null}
      </form>
      {!q ? null : sources.length ? (
        <ul className="flex flex-col divide-y rounded-lg border" aria-label="Results">
          {sources.map((s) => (
            <li key={`${s.type}-${s.id}`} className="flex flex-col gap-1 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/w/${slug}${s.href}`} className="font-medium underline-offset-4 hover:underline">
                  {s.title}
                </Link>
                <Badge variant="outline">{TYPE_LABELS[s.type]}</Badge>
              </div>
              <p className="line-clamp-2 text-sm text-muted-foreground">{s.text}</p>
              <p className="text-xs text-muted-foreground">{[s.who, s.date].filter(Boolean).join(" · ")}</p>
            </li>
          ))}
        </ul>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchIcon />
            </EmptyMedia>
            <EmptyTitle>Nothing matches</EmptyTitle>
            <EmptyDescription>Only records you can see are searched. Try fewer or different words.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </>
  );
}

export default function SearchPage(props: PageProps<"/w/[workspace]/search">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Search params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
