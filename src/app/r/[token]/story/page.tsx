import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RecapStory } from "@/components/recaps/recap-story";
import { readShare } from "@/server/recaps/share-store";

export const metadata: Metadata = { title: "Recap story", robots: { index: false, follow: false } };

/** Story mode for a shared recap: the same Blobs snapshot, still no database. */
async function Story({ params }: { params: PageProps<"/r/[token]/story">["params"] }) {
  const { token } = await params;
  const s = await readShare(token);
  if (!s) notFound();
  return <RecapStory snapshot={s} closeHref={`/r/${token}`} scrollHref={`/r/${token}`} />;
}

export default function SharedStoryPage(props: PageProps<"/r/[token]/story">) {
  return (
    <Suspense fallback={null}>
      <Story params={props.params} />
    </Suspense>
  );
}
