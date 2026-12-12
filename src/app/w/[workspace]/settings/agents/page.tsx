import { BotIcon, TerminalIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AgentCard, CreateAgentForm, type AgentView } from "@/components/settings/agents-panel";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { formatDate } from "@/lib/time";
import { listAgents } from "@/server/agents/service";
import { can } from "@/server/authz/policy";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Agents" };

async function Agents({ params }: { params: PageProps<"/w/[workspace]/settings/agents">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const list = await listAgents(actor);
  const now = new Date();
  const fmt = (d: Date) => formatDate(d, workspace.dateFormat, workspace.timezone);
  const views: AgentView[] = list.map((a) => ({
    memberId: a.memberId,
    name: a.name,
    description: a.description,
    role: a.role,
    status: a.status,
    creatorName: a.creatorName,
    canManage: a.canManage,
    tokens: a.tokens.map((t) => ({
      id: t.id,
      name: t.name,
      prefix: t.prefix,
      scopes: t.scopes,
      expires: fmt(t.expiresAt),
      lastUsed: t.lastUsedAt ? fmt(t.lastUsedAt) : null,
      state: t.revokedAt ? "revoked" : t.expiresAt <= now ? "expired" : "active",
    })),
  }));
  return (
    <>
      {can(actor.role, "content.write") ? (
        <SectionCard title="New agent" icon={BotIcon} description="Agents post check-ins and activity with a token. They can't sign in, and they never get your permissions.">
          <CreateAgentForm slug={slug} />
        </SectionCard>
      ) : null}
      <SectionCard title="Agents" icon={BotIcon} description="Their work is always labelled Agent. Add an agent to a team from the team's page so it can post there.">
        {views.length ? (
          <ul className="flex flex-col gap-3">
            {views.map((a) => (
              <AgentCard key={a.memberId} slug={slug} agent={a} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No agents yet.</p>
        )}
      </SectionCard>
      <SectionCard title="Posting from an agent" icon={TerminalIcon} description="Requests are buffered and appear within about a minute. Add ?immediate=true to write straight away.">
        <pre className="overflow-x-auto rounded-md border bg-muted/40 p-3 text-xs">
          {`curl -X POST https://<this-site>/api/v1/agent/checkins \\
  -H "Authorization: Bearer $TRUEZEHN_AGENT_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"team":"core","progress":"Finished Task 12","plan":"- Task 13","blockers":[{"text":"Need review","waitingOn":"ada"}]}'

curl -X POST https://<this-site>/api/v1/agent/activities \\
  -H "Authorization: Bearer $TRUEZEHN_AGENT_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"id":"release-v1.2.0","kind":"shipped","title":"Released v1.2.0","url":"https://github.com/o/r/releases/tag/v1.2.0"}'`}
        </pre>
      </SectionCard>
    </>
  );
}

export default function AgentsPage(props: PageProps<"/w/[workspace]/settings/agents">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Agents params={props.params} />
    </Suspense>
  );
}
