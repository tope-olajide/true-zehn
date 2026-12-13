import { BookOpenIcon, BotIcon, KeyRoundIcon, PlugZapIcon, WebhookIcon } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { ApiKeyForm, ApiOp, SourceForm, WebhookForm } from "@/components/settings/api-forms";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/time";
import { SCOPE_LABELS } from "@/server/api/rules";
import { listApiKeys, listSources, listWebhooks } from "@/server/api/service";
import { can } from "@/server/authz/policy";
import { WEBHOOK_EVENTS } from "@/server/db/schema";
import { API_SCOPES } from "@/server/db/schema/agents";
import { listTeams } from "@/server/teams/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "API and webhooks" };

const VERIFY = `// Node: verify a TrueZehn webhook (raw body, before JSON.parse)
import { createHmac, timingSafeEqual } from "node:crypto";
export function verify(secret, rawBody, header) {
  const { t, v1 } = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false; // replay window
  const expected = createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest();
  const given = Buffer.from(v1, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}`;

async function Api({ params }: { params: PageProps<"/w/[workspace]/settings/api">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const isAdmin = can(actor.role, "workspace.update");
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const [keys, hooks, sources, teams] = await Promise.all([listApiKeys(actor), isAdmin ? listWebhooks(actor) : Promise.resolve([]), isAdmin ? listSources(actor) : Promise.resolve([]), isAdmin ? listTeams(actor) : Promise.resolve([])]);
  const fmt = (d: Date) => formatDate(d, workspace.dateFormat, workspace.timezone, { withTime: true });
  const scopes = API_SCOPES.map((s) => ({ value: s, label: SCOPE_LABELS[s], disabled: (s === "sources:write" && !isAdmin) || (actor.role === "read_only" && s.endsWith(":write")) }));
  return (
    <>
      <SectionCard title="API keys" icon={KeyRoundIcon} description="For scripts and tools. A key acts as you, with your role and only what you can see. Keys are shown once and stored as hashes.">
        <div className="flex flex-col gap-4">
          {keys.length ? (
            <ul className="flex flex-col divide-y" aria-label="Your API keys">
              {keys.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="font-medium">{k.name}</span>
                  <code className="text-xs text-muted-foreground">{k.prefix}…</code>
                  {k.scopes.map((s) => (
                    <Badge key={s} variant="muted">
                      {s}
                    </Badge>
                  ))}
                  <span className="text-xs text-muted-foreground">
                    expires {fmt(k.expiresAt)}
                    {k.lastUsedAt ? ` · last used ${fmt(k.lastUsedAt)}` : " · never used"}
                  </span>
                  <ApiOp slug={slug} op="key.revoke" id={k.id} confirmText={`Revoke "${k.name}"? Anything using it stops working.`}>
                    Revoke
                  </ApiOp>
                </li>
              ))}
            </ul>
          ) : null}
          <ApiKeyForm slug={slug} scopes={scopes} />
        </div>
      </SectionCard>

      <SectionCard title="Connect an AI tool (MCP) or the CLI" icon={BotIcon} description="Give Claude, Cursor, VS Code or Kiro your team's context. Tools act as the key's owner; for an agent teammate, issue its key from Settings → Agents so it never gets your access.">
        <div className="flex flex-col gap-3 text-sm">
          <p>
            MCP URL: <code className="break-all">{origin}/api/mcp</code>. Tools: <code>agent_briefing</code>, <code>drift_check</code>, <code>list_activity</code>, <code>list_goals</code>, <code>search_memory</code>, <code>log_work</code>, <code>post_goal_update</code>, <code>whoami</code>. Each needs its permission on the key (briefing: read activity; drift check and Memory: search Memory).
          </p>
          <p className="font-medium">Claude Code</p>
          <pre className="overflow-x-auto rounded-md border bg-muted/40 p-2 text-xs">{`claude mcp add --transport http truezehn ${origin}/api/mcp --header "Authorization: Bearer tzak_…"`}</pre>
          <p className="font-medium">Cursor (~/.cursor/mcp.json), VS Code (.vscode/mcp.json, key &quot;servers&quot;) and Kiro (.kiro/settings/mcp.json)</p>
          <pre className="overflow-x-auto rounded-md border bg-muted/40 p-2 text-xs">{JSON.stringify({ mcpServers: { truezehn: { url: `${origin}/api/mcp`, headers: { Authorization: "Bearer tzak_…" } } } }, null, 2)}</pre>
          <p className="font-medium">Claude Desktop and other stdio-only clients</p>
          <pre className="overflow-x-auto rounded-md border bg-muted/40 p-2 text-xs">{`npx mcp-remote ${origin}/api/mcp --header "Authorization: Bearer tzak_…"`}</pre>
          <p className="font-medium">CLI (Node 20+, one file, no install)</p>
          <pre className="overflow-x-auto rounded-md border bg-muted/40 p-2 text-xs">{`curl -fsSLO ${origin}/cli/truezehn.mjs
node truezehn.mjs login ${origin} tzak_…
node truezehn.mjs brief billing
node truezehn.mjs drift "Add Elasticsearch to invoice search"   # exits 2 on a conflict
node truezehn.mjs log shipped "Released web 1.8" --id rel-1.8`}</pre>
          <p className="text-muted-foreground">Good agent habit: start with agent_briefing, run drift_check on the plan before changing anything, and log_work when done.</p>
        </div>
      </SectionCard>
      {isAdmin ? (
        <SectionCard title="Webhooks" icon={WebhookIcon} description="TrueZehn posts signed JSON to your URL when things happen. Only records everyone in the workspace can see are sent. Failed deliveries retry at 1, 5 and 30 minutes; 10 failures in a row turn the webhook off.">
          <div className="flex flex-col gap-4">
            {hooks.map((w) => (
              <div key={w.id} className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="break-all">{w.url}</code>
                  <Badge variant={w.status === "active" ? "success" : "muted"}>{w.status === "active" ? "On" : "Off"}</Badge>
                  {w.description ? <span className="text-muted-foreground">{w.description}</span> : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  {w.events.join(", ")}
                  {w.lastSuccessAt ? ` · last delivered ${fmt(w.lastSuccessAt)}` : ""}
                  {w.lastError ? ` · last error: ${w.lastError}` : ""}
                </p>
                {w.recent.length ? (
                  <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground" aria-label="Recent deliveries">
                    {w.recent.map((d) => (
                      <li key={d.id}>
                        {fmt(d.createdAt)} · {d.event} · {d.status === "sent" ? `delivered (HTTP ${d.responseStatus})` : d.status === "queued" ? `retrying (attempt ${d.attempts})` : `failed: ${d.lastError}`}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="flex flex-wrap gap-1">
                  <ApiOp slug={slug} op="hook.ping" id={w.id} variant="outline">
                    Send a test
                  </ApiOp>
                  <ApiOp slug={slug} op={w.status === "active" ? "hook.disable" : "hook.enable"} id={w.id}>
                    {w.status === "active" ? "Turn off" : "Turn on"}
                  </ApiOp>
                  <ApiOp slug={slug} op="hook.rotate" id={w.id} confirmText="Make a new signing secret? The old one stops working now.">
                    New secret
                  </ApiOp>
                  <ApiOp slug={slug} op="hook.delete" id={w.id} confirmText="Delete this webhook?">
                    Delete
                  </ApiOp>
                </div>
              </div>
            ))}
            <WebhookForm slug={slug} events={[...WEBHOOK_EVENTS]} />
          </div>
        </SectionCard>
      ) : null}

      {isAdmin ? (
        <SectionCard title="Custom sources" icon={PlugZapIcon} description="Bring in any tool that can send JSON: map its fields once, then post events with an admin's API key (sources:write). The same id is only ever added once.">
          <div className="flex flex-col gap-4">
            {sources.length ? (
              <ul className="flex flex-col divide-y" aria-label="Custom sources">
                {sources.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <span className="font-medium">{s.name}</span>
                    <code className="text-xs break-all">POST {origin}/api/v1/sources/{s.slug}/events</code>
                    <span className="text-xs text-muted-foreground">{s.lastEventAt ? `last event ${fmt(s.lastEventAt)}` : "no events yet"}</span>
                    <ApiOp slug={slug} op="source.delete" id={s.id} confirmText={`Delete "${s.name}"? Activity it sent stays.`}>
                      Delete
                    </ApiOp>
                  </li>
                ))}
              </ul>
            ) : null}
            <SourceForm slug={slug} teams={teams.map((t) => ({ id: t.id, name: t.name }))} />
          </div>
        </SectionCard>
      ) : null}

      <SectionCard title="API reference" icon={BookOpenIcon} description="REST over HTTPS with JSON. Send Authorization: Bearer tzak_…">
        <div className="flex flex-col gap-3 text-sm">
          <ul className="flex flex-col gap-1 font-mono text-xs">
            <li>GET /api/v1/me (activities:read)</li>
            <li>GET /api/v1/activities?since=&amp;kind=&amp;limit=&amp;cursor= (activities:read)</li>
            <li>POST /api/v1/activities, with an Idempotency-Key header for safe retries (activities:write)</li>
            <li>GET /api/v1/goals (goals:read)</li>
            <li>POST /api/v1/goals/&#123;id&#125;/updates (goals:write)</li>
            <li>GET /api/v1/memory?q= (memory:read)</li>
            <li>POST /api/v1/sources/&#123;slug&#125;/events, one event or an array of up to 100 (sources:write)</li>
          </ul>
          <p>
            Machine-readable spec:{" "}
            <a href="/api/v1/openapi.json" className="underline underline-offset-4">
              /api/v1/openapi.json
            </a>
            . Rate limit: 120 requests a minute per IP.
          </p>
          <pre className="overflow-x-auto rounded-md border bg-muted/40 p-2 text-xs">{`curl -X POST ${origin}/api/v1/activities \\
  -H "Authorization: Bearer tzak_…" -H "Idempotency-Key: release-1.8" \\
  -H "Content-Type: application/json" \\
  -d '{"kind":"shipped","title":"Released web 1.8"}'`}</pre>
          <p>
            Webhooks send headers <code>TrueZehn-Event</code>, <code>TrueZehn-Delivery</code> (the same on retries, so you can dedupe) and <code>TrueZehn-Signature: t=&lt;unix&gt;,v1=&lt;hex HMAC-SHA256 of &quot;t.body&quot;&gt;</code>.
          </p>
          <pre className="overflow-x-auto rounded-md border bg-muted/40 p-2 text-xs">{VERIFY}</pre>
        </div>
      </SectionCard>
    </>
  );
}

export default function ApiPage(props: PageProps<"/w/[workspace]/settings/api">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Api params={props.params} />
    </Suspense>
  );
}
