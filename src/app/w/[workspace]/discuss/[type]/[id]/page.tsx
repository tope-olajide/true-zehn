import { ArrowUpRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Discussion } from "@/components/collaboration/discussion";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Button } from "@/components/ui/button";
import { discussionTarget, isDiscussable } from "@/server/collaboration/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Discussion" };

/** The discussion for any shared record; check-ins (which have no page of their own) link here. */
async function Discuss({ params }: { params: PageProps<"/w/[workspace]/discuss/[type]/[id]">["params"] }) {
  const { workspace: slug, type, id } = await params;
  if (!isDiscussable(type)) notFound();
  const { actor, workspace } = await requireWorkspace(slug);
  const target = await discussionTarget(actor, type, id);
  if (!target) notFound();
  return (
    <>
      <PageHeader
        title={target.title}
        description={[target.who, target.date].filter(Boolean).join(" · ")}
        actions={
          <Button asChild size="sm" variant="outline">
            <Link href={`/w/${slug}${target.href}`}>
              Open the record
              <ArrowUpRightIcon data-icon="inline-end" />
            </Link>
          </Button>
        }
      />
      <Discussion actor={actor} slug={slug} type={type} id={id} dateFormat={workspace.dateFormat} timezone={workspace.timezone} />
    </>
  );
}

export default function DiscussPage(props: PageProps<"/w/[workspace]/discuss/[type]/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Discuss params={props.params} />
    </Suspense>
  );
}
