import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BuilderPage } from "@/components/recaps/builder-page";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { can } from "@/server/authz/policy";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "New recap" };

async function NewRecap({ params, searchParams }: { params: PageProps<"/w/[workspace]/recaps/new">["params"]; searchParams: PageProps<"/w/[workspace]/recaps/new">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace } = await requireWorkspace(slug);
  if (!can(actor.role, "content.write")) notFound();
  return <BuilderPage actor={actor} slug={slug} weekStart={workspace.weekStart} sp={sp} kind="recap" />;
}

export default function NewRecapPage(props: PageProps<"/w/[workspace]/recaps/new">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewRecap params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
