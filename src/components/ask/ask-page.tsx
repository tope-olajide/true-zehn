import { BookmarkIcon, HistoryIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { AskChat, type ChatMessage } from "@/components/ask/ask-chat";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { listProjects, myTeams } from "@/server/activity/service";
import { listConversations, savedAnswers } from "@/server/ask/service";
import type { Actor } from "@/server/workspaces/service";

/** Shared Ask Zehn layout: history and saved answers beside the conversation. */
export async function AskPage({ actor, slug, workspace, conversationId, messages }: { actor: Actor; slug: string; workspace: { dateFormat: string; timezone: string }; conversationId: string | null; messages: ChatMessage[] }) {
  const [history, saved, teams, projects] = await Promise.all([listConversations(actor), savedAnswers(actor), myTeams(actor), listProjects(actor)]);
  const fmt = (d: Date) => formatDate(d, workspace.dateFormat, workspace.timezone);
  return (
    <>
      <PageHeader
        title="Ask Zehn"
        description="Questions about your workspace, answered from records you can see, with every claim cited."
        actions={
          conversationId ? (
            <Button asChild size="sm" variant="outline">
              <Link href={`/w/${slug}/ask`}>
                <PlusIcon data-icon="inline-start" />
                New question
              </Link>
            </Button>
          ) : null
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <AskChat key={conversationId ?? "new"} slug={slug} conversationId={conversationId} initial={messages} teams={teams} projects={projects.map((p) => ({ id: p.id, name: p.name }))} />
        <aside className="flex flex-col gap-6" aria-label="Ask history">
          <SectionCard title="History" icon={HistoryIcon} description="Only you see your questions.">
            {history.length ? (
              <ul className="flex flex-col gap-1.5 text-sm">
                {history.map((h) => (
                  <li key={h.id}>
                    <Link href={`/w/${slug}/ask/${h.id}`} aria-current={h.id === conversationId ? "page" : undefined} className={`line-clamp-2 underline-offset-4 hover:underline ${h.id === conversationId ? "font-medium" : ""}`}>
                      {h.title}
                    </Link>
                    <span className="text-xs text-muted-foreground">{fmt(h.updatedAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No questions yet.</p>
            )}
          </SectionCard>
          <SectionCard title="Saved answers" icon={BookmarkIcon}>
            {saved.length ? (
              <ul className="flex flex-col gap-1.5 text-sm">
                {saved.map((s) => (
                  <li key={s.id}>
                    <Link href={`/w/${slug}/ask/${s.conversationId}`} className="line-clamp-2 underline-offset-4 hover:underline">
                      {s.title}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Use Save answer to keep one here.</p>
            )}
          </SectionCard>
        </aside>
      </div>
    </>
  );
}
