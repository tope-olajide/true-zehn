import { ArrowRightIcon, LayersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SourceBadge } from "@/components/shared/badges";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { CreateWorkspaceForm } from "@/components/workspaces/create-workspace-form";
import { requireUser } from "@/server/auth/session";
import { listMyWorkspaces } from "@/server/workspaces/service";

export const metadata: Metadata = { title: "Your workspaces" };

async function Workspaces({ searchParams }: { searchParams: PageProps<"/app">["searchParams"] }) {
  const user = await requireUser("/app");
  const [{ new: wantsNew }, workspaces] = await Promise.all([searchParams, listMyWorkspaces(user.id)]);

  // One workspace and no explicit request to create another: go straight in.
  if (workspaces.length === 1 && !wantsNew) redirect(`/w/${workspaces[0]!.slug}`);

  return (
    <>
      <PageHeader
        title={workspaces.length ? "Your workspaces" : `Welcome, ${user.name.split(/\s+/)[0]}`}
        description={
          workspaces.length
            ? "Pick a workspace, or create a new one for another team."
            : "Create your team's workspace to get started. It takes a few seconds."
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_minmax(0,26rem)]">
        {workspaces.length ? (
          <ItemGroup className="gap-2">
            {workspaces.map((w) => (
              <Item key={w.id} role="listitem" variant="outline" asChild>
                <Link href={`/w/${w.slug}`}>
                  <ItemMedia variant="icon">
                    <LayersIcon />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle>{w.name}</ItemTitle>
                    <ItemDescription className="capitalize">{w.role.replace("_", " ")}</ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    {w.isDemo ? <SourceBadge source="sample" /> : null}
                    <ArrowRightIcon className="size-4 text-muted-foreground" aria-hidden />
                  </ItemActions>
                </Link>
              </Item>
            ))}
          </ItemGroup>
        ) : null}
        <Card className={workspaces.length ? "" : "lg:col-span-2 lg:max-w-xl"}>
          <CardHeader>
            <CardTitle className="text-h3">
              <h2>Create a workspace</h2>
            </CardTitle>
            <CardDescription>A workspace holds one team&apos;s work, check-ins, goals, and history.</CardDescription>
          </CardHeader>
          <CardContent>
            <CreateWorkspaceForm />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

export default function AppHome(props: PageProps<"/app">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Workspaces searchParams={props.searchParams} />
    </Suspense>
  );
}
