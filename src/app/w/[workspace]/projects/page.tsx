import { FolderKanbanIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NewProjectDialog } from "@/components/activity/project-forms";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/time";
import { listProjectsWithStats } from "@/server/activity/feed";
import { myTeams } from "@/server/activity/service";
import { can } from "@/server/authz/policy";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Projects" };

async function Projects({ params }: { params: PageProps<"/w/[workspace]/projects">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const [projects, teams] = await Promise.all([listProjectsWithStats(actor), myTeams(actor)]);
  const canWrite = can(actor.role, "content.write");
  return (
    <>
      <PageHeader title="Projects" description="Related work across people, teams and sources. Counts include only what you can see." actions={canWrite ? <NewProjectDialog slug={slug} teams={teams} /> : undefined} />
      {projects.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <li key={p.id} className="flex flex-col gap-2 rounded-lg border p-4">
              <div className="flex items-center gap-2">
                <Link href={`/w/${slug}/projects/${p.slug}`} className="font-medium underline-offset-4 hover:underline">
                  {p.name}
                </Link>
                {p.status === "archived" ? <Badge variant="muted">Archived</Badge> : null}
              </div>
              {p.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{p.description}</p> : null}
              <p className="text-xs text-muted-foreground">
                {[p.teamName, `${p.items} ${p.items === 1 ? "item" : "items"}`, p.lastAt ? `last ${formatDate(p.lastAt, workspace.dateFormat, workspace.timezone)}` : null].filter(Boolean).join(" · ")}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={FolderKanbanIcon} title="No projects yet" description="Create one here, or start one from Log work." action={canWrite ? <NewProjectDialog slug={slug} teams={teams} /> : undefined} />
      )}
    </>
  );
}

export default function ProjectsPage(props: PageProps<"/w/[workspace]/projects">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Projects params={props.params} />
    </Suspense>
  );
}
