import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BuilderPage } from "@/components/recaps/builder-page";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { can } from "@/server/authz/policy";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Contribution record" };

async function Contribution({ params, searchParams }: { params: PageProps<"/w/[workspace]/recaps/contribution">["params"]; searchParams: PageProps<"/w/[workspace]/recaps/contribution">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace } = await requireWorkspace(slug);
  if (!can(actor.role, "content.write")) notFound();
  return <BuilderPage actor={actor} slug={slug} weekStart={workspace.weekStart} sp={sp} kind="contribution" />;
}

export default function ContributionPage(props: PageProps<"/w/[workspace]/recaps/contribution">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Contribution params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
