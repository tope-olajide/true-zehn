import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AskPage } from "@/components/ask/ask-page";
import type { ChatMessage } from "@/components/ask/ask-chat";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { getConversation } from "@/server/ask/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Ask Zehn" };

async function Conversation({ params }: { params: PageProps<"/w/[workspace]/ask/[id]">["params"] }) {
  const { workspace: slug, id } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await getConversation(actor, id).catch(() => null);
  if (!data) notFound();
  const messages: ChatMessage[] = data.messages.map((m) => ({
    id: m.id,
    role: m.role,
    text: m.content,
    status: m.status,
    model: m.model,
    coverage: m.coverage,
    saved: Boolean(m.savedAt),
    // Only cited sources are kept with a saved answer; each is re-checked against your access now.
    sources: m.sources.map((s) => ({ ref: s.ref, type: s.type, title: s.title, date: s.date, href: s.href })),
  }));
  return <AskPage actor={actor} slug={slug} workspace={workspace} conversationId={id} messages={messages} />;
}

export default function AskConversationPage(props: PageProps<"/w/[workspace]/ask/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Conversation params={props.params} />
    </Suspense>
  );
}
