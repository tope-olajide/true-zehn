import { DownloadIcon, PlayIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SnapshotView } from "@/components/recaps/snapshot-view";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { Wordmark } from "@/components/shell/wordmark";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { readShare } from "@/server/recaps/share-store";

/**
 * Public read-only recap (FR-059). Reads one Blobs snapshot: no session, no database. Revoking
 * deletes the blob, so the next request is a 404.
 */
export async function generateMetadata({ params }: PageProps<"/r/[token]">): Promise<Metadata> {
  const { token } = await params;
  const s = await readShare(token);
  if (!s) return { title: "Link not available", robots: { index: false, follow: false } };
  const description = `${s.period.label} · ${s.numbers
    .slice(0, 3)
    .map((n) => `${n.value} ${n.label}`)
    .join(", ")}`;
  return { title: s.title, description, robots: { index: false, follow: false }, openGraph: { title: s.title, description, type: "article" }, twitter: { card: "summary_large_image", title: s.title, description } };
}

async function Shared({ params }: { params: PageProps<"/r/[token]">["params"] }) {
  const { token } = await params;
  const s = await readShare(token);
  if (!s) notFound();
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
        <span className="flex-1 text-muted-foreground">Read-only copy shared from TrueZehn{s.sharedAt ? ` on ${s.sharedAt.slice(0, 10)}` : ""}. It doesn&apos;t change unless the author updates it.</span>
        <Button asChild size="sm">
          <Link href={`/r/${token}/story`}>
            <PlayIcon data-icon="inline-start" />
            Play story
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <a href={`/r/${token}/pdf`} download>
            <DownloadIcon data-icon="inline-start" />
            PDF
          </a>
        </Button>
      </div>
      <SnapshotView s={s} />
    </>
  );
}

export default function SharedRecapPage(props: PageProps<"/r/[token]">) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex h-14 items-center justify-between px-4 sm:px-6">
        <Link href="/" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Wordmark />
          <span className="sr-only"> home</span>
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <Shared params={props.params} />
        </Suspense>
      </main>
    </div>
  );
}
