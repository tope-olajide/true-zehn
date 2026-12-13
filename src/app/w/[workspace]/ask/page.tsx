import type { Metadata } from "next";
import { Suspense } from "react";
import { AskPage } from "@/components/ask/ask-page";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Ask Zehn" };

async function Ask({ params }: { params: PageProps<"/w/[workspace]/ask">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  return <AskPage actor={actor} slug={slug} workspace={workspace} conversationId={null} messages={[]} />;
}

export default function AskZehnPage(props: PageProps<"/w/[workspace]/ask">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Ask params={props.params} />
    </Suspense>
  );
}
