import { BookMarkedIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CaptureForm } from "@/components/library/library-forms";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Button } from "@/components/ui/button";
import { listProjects, myTeams } from "@/server/activity/service";
import { can } from "@/server/authz/policy";
import { requireUser } from "@/server/auth/session";
import { listMyWorkspaces, toActor } from "@/server/workspaces/service";

export const metadata: Metadata = { title: "Save to library", robots: { index: false } };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

/** Target of the bookmarklet and the Android share sheet (web app share_target). */
async function Save({ searchParams }: { searchParams: PageProps<"/save">["searchParams"] }) {
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  const me = await requireUser(`/save${qs.size ? `?${qs}` : ""}`);
  const all = (await listMyWorkspaces(me.id)).filter((w) => can(w.role, "content.write"));
  // Share sheets often put the link inside the text.
  const text = one(sp.text).slice(0, 5000);
  const url = one(sp.url) || /https?:\/\/\S+/.exec(text)?.[0] || "";
  const notes = text.replace(url, "").trim();
  const initial = { url, title: one(sp.title).slice(0, 200), notes };
  if (!all.length) {
    return <p className="text-sm text-muted-foreground">You need a workspace where you can post before saving. <Link href="/app" className="underline">Open TrueZehn</Link></p>;
  }
  const ws = all.find((w) => w.slug === one(sp.ws)) ?? (all.length === 1 ? all[0] : null);
  if (!ws) {
    return (
      <>
        <PageHeader title="Save to which workspace?" />
        <div className="flex flex-wrap gap-2">
          {all.map((w) => (
            <Button key={w.id} asChild variant="outline">
              <Link href={`/save?${new URLSearchParams({ ...Object.fromEntries(qs), ws: w.slug })}`}>{w.name}</Link>
            </Button>
          ))}
        </div>
      </>
    );
  }
  const actor = toActor(ws, me.id);
  const [teams, projects] = await Promise.all([myTeams(actor), listProjects(actor)]);
  return (
    <>
      <PageHeader title="Save to library" description={`Saving to ${ws.name}. Private unless you share it.`} />
      <SectionCard title={initial.title || "New item"} icon={BookMarkedIcon}>
        <CaptureForm slug={ws.slug} teams={teams} projects={projects} initial={initial} />
      </SectionCard>
    </>
  );
}

export default function SavePage(props: PageProps<"/save">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Save searchParams={props.searchParams} />
    </Suspense>
  );
}
