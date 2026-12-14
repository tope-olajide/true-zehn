import Link from "next/link";
import { SectionCard } from "@/components/shared/section-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PROVIDERS } from "@/server/connectors/registry";
import type { connectorView } from "@/server/connectors/service";
import type { ProviderId } from "@/server/connectors/types";
import { ConnectorMapRow, ConnectorOp, ConnectorSelect, ConnectorTokenForm } from "./connector-forms";

type View = Awaited<ReturnType<typeof connectorView>>;
const NOTICE: Record<string, string> = {
  connected: "connected. History from the last 12 months is importing in the background; it usually takes a minute or two.",
  denied: "wasn't connected: the request was cancelled.",
  expired: "link expired or was started by someone else. Try again.",
  failed: "didn't finish connecting. Check the app's credentials in Admin and try again.",
};

/** Integrations card for one generic connector: status, connect, runs, sync, team, mapping. */
export function ConnectorCard({ slug, provider, appReady, view, isAdmin, canWrite, isOwner, notice, fmt, people, teams, notionParents, authorizeHref }: { slug: string; provider: ProviderId; appReady: boolean; view: View; isAdmin: boolean; canWrite: boolean; isOwner: boolean; notice: string | null; fmt: (d: Date) => string; people: { memberId: string; name: string }[]; teams: { id: string; name: string }[]; notionParents?: { id: string; title: string }[] | null; authorizeHref?: string | null }) {
  const def = PROVIDERS[provider];
  // Calendars are personal: each person connects their own. Everything else is a workspace admin's job.
  const canManage = def.personal ? canWrite : isAdmin;
  isAdmin = isAdmin && !def.personal;
  const status = !appReady ? "Not configured" : !view ? "Not connected" : view.conn.status === "error" ? "Needs attention" : "Connected";
  const variant = status === "Connected" ? "success" : status === "Needs attention" ? "destructive" : "muted";
  return (
    <div id={provider} className="scroll-mt-20">
      <SectionCard
        title={
          <span className="flex items-center gap-2">
            {def.label} {def.personal ? <Badge variant="outline">Just you</Badge> : null} <Badge variant={variant}>{status}</Badge>
          </span>
        }
        description={def.description}
      >
        <div className="flex flex-col gap-4 text-sm">
          {notice && NOTICE[notice] ? (
            <Alert variant={notice === "connected" ? "default" : "destructive"}>
              <AlertDescription>
                {def.label} {NOTICE[notice]}
              </AlertDescription>
            </Alert>
          ) : null}
          {!appReady ? (
            isOwner ? (
              <Button asChild size="sm" className="self-start">
                <Link href={`/admin#${def.app}`}>Set up the {def.app === "atlassian" ? "Atlassian" : def.app === "microsoft" ? "Microsoft" : def.label} app in Admin</Link>
              </Button>
            ) : (
              <p className="text-muted-foreground">Ask the instance owner to register the app in Admin → Integration apps.</p>
            )
          ) : !view ? (
            canManage ? (
              def.token ? (
                <ConnectorTokenForm slug={slug} provider={provider} label={def.token.fields[0]?.label ?? "Token"} help={def.token.help} authorizeHref={authorizeHref ?? null} />
              ) : (
                <ConnectorOp slug={slug} provider={provider} op="connect" variant="default">
                  Connect {def.label}
                </ConnectorOp>
              )
            ) : (
              <p className="text-muted-foreground">{def.personal ? "Your role is read-only." : `Ask a workspace admin to connect ${def.label}.`}</p>
            )
          ) : (
            <>
              {view.conn.lastError ? (
                <Alert variant="destructive">
                  <AlertDescription>{view.conn.lastError}</AlertDescription>
                </Alert>
              ) : null}
              <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
                <dt className="text-muted-foreground">Account</dt>
                <dd>{view.conn.accountLogin}</dd>
                <dt className="text-muted-foreground">Last sync</dt>
                <dd>{view.conn.lastSyncAt ? fmt(view.conn.lastSyncAt) : "Importing…"}</dd>
                {def.personal ? (
                  <>
                    <dt className="text-muted-foreground">Time off</dt>
                    <dd>Synced daily: 30 days back to 6 months ahead. Counts as your time off.</dd>
                  </>
                ) : def.webhook ? (
                  <>
                    <dt className="text-muted-foreground">Live updates</dt>
                    <dd>{provider === "notion" ? "Through the integration's webhook (set up by the instance owner)" : view.webhooks ? `${view.webhooks} webhook${view.webhooks === 1 ? "" : "s"} registered` : "Not registered yet (Sync now retries)"}</dd>
                  </>
                ) : (
                  <>
                    <dt className="text-muted-foreground">Updates</dt>
                    <dd>Daily, and on Sync now</dd>
                  </>
                )}
              </dl>
              {view.runs.length ? (
                <ul className="flex flex-col gap-1 text-xs text-muted-foreground" aria-label={`Recent ${def.label} syncs`}>
                  {view.runs.map((r) => (
                    <li key={r.id}>
                      {fmt(r.startedAt)} · {r.kind === "webhooks" ? "Live updates" : r.kind === "backfill" ? "12-month import" : "Sync"} · {r.status === "ok" ? `${r.inserted} new, ${r.skipped} already here` : r.status === "running" ? "running" : `failed: ${r.error}`}
                    </li>
                  ))}
                </ul>
              ) : null}
              {canManage ? (
                <div className="flex flex-wrap items-center gap-2">
                  <ConnectorOp slug={slug} provider={provider} op="sync">
                    Sync now
                  </ConnectorOp>
                  <ConnectorOp slug={slug} provider={provider} op="disconnect" variant="ghost" confirmText={`Disconnect ${def.label}? New work stops arriving; imported history stays.`}>
                    Disconnect
                  </ConnectorOp>
                </div>
              ) : null}
              {isAdmin ? <ConnectorSelect slug={slug} provider={provider} op="team" name="teamId" label={`Team for ${def.label} work`} value={view.conn.teamId} options={teams} empty="No team (workspace-wide)" /> : null}
              {isAdmin && provider === "notion" ? (
                notionParents?.length ? (
                  <ConnectorSelect slug={slug} provider="notion" op="notion-parent" name="parentId" label="Export recaps under" value={view.exportParent?.id ?? null} options={notionParents.map((p) => ({ id: p.id, name: p.title }))} empty="Choose a page" />
                ) : (
                  <p className="text-xs text-muted-foreground">To export recaps, share a Notion page with TrueZehn (⋯ → Connections), then reload this page and pick it here.</p>
                )
              ) : null}
              {isAdmin && view.people.length ? (
                <div className="flex flex-col gap-2">
                  <p className="font-medium">Member mapping</p>
                  <p className="text-xs text-muted-foreground">People with the same verified email are matched automatically. Unmapped work shows under {def.label}.</p>
                  <ul className="flex flex-col divide-y">
                    {view.people.map((p) => (
                      <ConnectorMapRow key={p.id} slug={slug} provider={provider} label={def.label} id={p.id} name={p.name} count={p.n} memberId={view.links.find((l) => l.id === p.id)?.memberId ?? null} people={people} />
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </div>
      </SectionCard>
    </div>
  );
}
