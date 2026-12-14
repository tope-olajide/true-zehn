import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RecapStory } from "@/components/recaps/recap-story";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { recapSnapshot } from "@/server/recaps/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Recap story" };

async function Story({ params }: { params: PageProps<"/w/[workspace]/recaps/[id]/story">["params"] }) {
  const { workspace: slug, id } = await params;
  const { actor } = await requireWorkspace(slug);
  const data = await recapSnapshot(actor, id).catch(() => null);
  if (!data) notFound();
  const back = `/w/${slug}/recaps/${id}`;
  return <RecapStory snapshot={data.snapshot} closeHref={back} scrollHref={back} />;
}

export default function RecapStoryPage(props: PageProps<"/w/[workspace]/recaps/[id]/story">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Story params={props.params} />
    </Suspense>
  );
}
