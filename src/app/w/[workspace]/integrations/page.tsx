import { BookOpenIcon, GitPullRequestIcon, ListChecksIcon, MessageSquareIcon, UsersIcon, UsersRoundIcon } from "lucide-react";
import { ConnectLinearButton, LinearDisconnectButton, LinearMapRow, LinearSyncButton, LinearTeamSelect } from "@/components/integrations/linear-connection";
import { linearAppStatus, linearConnectionFor } from "@/server/linear/service";
import { ConnectorCard } from "@/components/integrations/connector-card";
import { PROVIDER_IDS, PROVIDERS } from "@/server/connectors/registry";
import { connectorApps, connectorView, notionExportParents } from "@/server/connectors/service";
import { ChannelButtons, ChannelEventsForm, SlackConnectButton, TeamsChannelForm } from "@/components/channels/channel-forms";
import { appStatus } from "@/server/channels/config";
import { workspaceChannelViews, type ChannelConnectionView } from "@/server/channels/service";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ConnectGithubButton, DisconnectButton, MapLoginRow, SyncNowButton, TeamSelect } from "@/components/integrations/github-connection";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { can } from "@/server/authz/policy";
import { connectionFor, githubAppStatus } from "@/server/github/service";
import { listMembers } from "@/server/members/service";
import { listTeams } from "@/server/teams/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Integrations" };

async function Integrations({ params, searchParams }: { params: PageProps<"/w/[workspace]/integrations">["params"]; searchParams: PageProps<"/w/[workspace]/integrations">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace, user } = await requireWorkspace(slug);
  const isAdmin = can(actor.role, "workspace.update");
  const [app, c] = await Promise.all([githubAppStatus(), connectionFor(actor)]);
  const [members, teams] = c && isAdmin ? await Promise.all([listMembers(actor), listTeams(actor)]) : [[], []];
  const people = members.filter((m) => m.status === "active" && m.memberType === "human").map((m) => ({ memberId: m.memberId, name: m.name }));
  const fmt = (d: Date) => formatDate(d, workspace.dateFormat, workspace.timezone, { withTime: true });
  const status = !app ? "Not configured" : !c ? "Not connected" : c.conn.status === "error" ? "Needs attention" : "Connected";
  const variant = status === "Connected" ? "success" : status === "Needs attention" ? "destructive" : "muted";
  const linked = new Map(c?.links.map((l) => [l.login.toLowerCase(), l.memberId]) ?? []);
  const seen = new Map((c?.logins ?? []).map((l) => [l.login.toLowerCase(), l]));
  for (const l of c?.links ?? []) if (!seen.has(l.login.toLowerCase())) seen.set(l.login.toLowerCase(), { login: l.login, n: 0 });
  const logins = [...seen.values()];
  const [channels, slackApp, linearApp, lin] = await Promise.all([workspaceChannelViews(actor), appStatus("slack"), linearAppStatus(), linearConnectionFor(actor)]);
  const [linMembers, linTeams] = lin && isAdmin ? (c ? [members, teams] : await Promise.all([listMembers(actor), listTeams(actor)])) : [[], []];
  const [connApps, connViews] = await Promise.all([connectorApps(), Promise.all(PROVIDER_IDS.map((pid) => connectorView(actor, pid)))]);
  const anyConn = connViews.some(Boolean);
  const [connMembers, connTeamRows] = anyConn && isAdmin ? await Promise.all([listMembers(actor), listTeams(actor)]) : [[], []];
  const connPeople = connMembers.filter((m) => m.status === "active" && m.memberType === "human").map((m) => ({ memberId: m.memberId, name: m.name }));
  const connTeams = connTeamRows.map((t) => ({ id: t.id, name: t.name }));
  const notionParentsList = isAdmin && connViews[PROVIDER_IDS.indexOf("notion")] ? await notionExportParents(actor).catch(() => null) : null;
  const linPeople = linMembers.filter((m) => m.status === "active" && m.memberType === "human").map((m) => ({ memberId: m.memberId, name: m.name }));
  const linearStatus = !linearApp ? "Not configured" : !lin ? "Not connected" : lin.conn.status === "error" ? "Needs attention" : "Connected";
  const linearNotice =
    sp.linear === "connected" ? "Linear connected. Completed issues from the last 12 months are importing in the background." : sp.linear === "denied" ? "Linear wasn't connected: the request was cancelled." : sp.linear === "expired" ? "That Linear link expired or was started by someone else. Try again." : sp.linear === "failed" ? "Linear didn't finish connecting. Check the Linear app's credentials in Admin and try again." : null;
  const slack = channels.find((x) => x.provider === "slack") ?? null;
  const teamsConn = channels.find((x) => x.provider === "teams") ?? null;
  const slackStatus = !slackApp ? "Not configured" : !slack ? "Not connected" : slack.status === "error" ? "Needs attention" : "Connected";
  const teamsStatus = !teamsConn ? "Not connected" : teamsConn.status === "error" ? "Needs attention" : "Connected";
  const slackNotice =
    sp.slack === "connected" ? "Slack connected. A channel post goes out when the next workspace decision is recorded; use Post a test to check now." : sp.slack === "denied" ? "Slack wasn't connected: the request was cancelled in Slack." : sp.slack === "expired" ? "That Slack link expired or was started by someone else. Try again." : sp.slack === "failed" ? "Slack didn't finish connecting. Check the Slack app's credentials in Admin and try again." : null;

  return (
    <>
      <PageHeader title="Integrations" description="Bring work from the tools your team already uses into Activity and the Morning Brief." />
      {sp.github === "connected" ? (
        <Alert>
          <GitPullRequestIcon />
          <AlertDescription>GitHub connected. The last 12 months of pull requests, issues and releases are importing in the background; it usually takes a minute or two.</AlertDescription>
        </Alert>
      ) : null}
      <SectionCard
        title={
          <span className="flex items-center gap-2">
            GitHub <Badge variant={variant}>{status}</Badge>
          </span>
        }
        icon={GitPullRequestIcon}
        description="Opened and merged pull requests, closed issues, and releases. Read-only: TrueZehn never writes to GitHub."
      >
        {!app ? (
          <div className="flex flex-col gap-3 text-sm">
            <p>The GitHub App for this TrueZehn instance hasn&apos;t been set up yet.</p>
            {user.instanceRole === "owner" ? (
              <Button asChild size="sm" className="self-start">
                <Link href="/admin#integrations">Set it up in Admin</Link>
              </Button>
            ) : (
              <p className="text-muted-foreground">Ask the instance owner to create it in Admin → Integration apps. It takes one click on GitHub.</p>
            )}
          </div>
        ) : !c ? (
          <div className="flex flex-col gap-3 text-sm">
            <p>Install the app on your GitHub account or organisation and pick the repositories to include.</p>
            {isAdmin ? <ConnectGithubButton slug={slug} /> : <p className="text-muted-foreground">Ask a workspace admin to connect GitHub.</p>}
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {c.conn.lastError ? (
              <Alert variant="destructive">
                <AlertDescription>{c.conn.lastError}</AlertDescription>
              </Alert>
            ) : null}
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
              <dt className="text-muted-foreground">Account</dt>
              <dd>@{c.conn.accountLogin}</dd>
              <dt className="text-muted-foreground">Repositories</dt>
              <dd>{c.conn.repos.length ? c.conn.repos.map((r) => r.fullName).join(", ") : "None selected yet"}</dd>
              <dt className="text-muted-foreground">Last sync</dt>
              <dd>{c.conn.lastSyncAt ? fmt(c.conn.lastSyncAt) : "Importing…"}</dd>
            </dl>
            {c.runs.length ? (
              <ul className="flex flex-col gap-1 text-xs text-muted-foreground" aria-label="Recent syncs">
                {c.runs.map((r) => (
                  <li key={r.id}>
                    {fmt(r.startedAt)} · {r.kind === "webhooks" ? "Live updates" : r.kind === "backfill" ? "12-month import" : "Sync now"} · {r.status === "ok" ? `${r.inserted} new, ${r.skipped} already here` : r.status === "running" ? "running" : `failed: ${r.error}`}
                  </li>
                ))}
              </ul>
            ) : null}
            {isAdmin ? (
              <div className="flex flex-wrap items-center gap-2">
                <SyncNowButton slug={slug} />
                <ConnectGithubButton slug={slug} label="Change repositories" />
                <DisconnectButton slug={slug} />
              </div>
            ) : null}
            {isAdmin ? <TeamSelect slug={slug} teamId={c.conn.teamId} teams={teams.map((t) => ({ id: t.id, name: t.name }))} /> : null}
          </div>
        )}
      </SectionCard>

      {c && isAdmin ? (
        <SectionCard title="Member mapping" icon={UsersIcon} description="Match GitHub accounts to people here, so their pull requests count as their work. Unmapped work shows under GitHub.">
          {logins.length ? (
            <ul className="flex flex-col divide-y">
              {logins.map((l) => (
                <MapLoginRow key={l.login} slug={slug} login={l.login} count={l.n} memberId={linked.get(l.login.toLowerCase()) ?? null} people={people} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">GitHub accounts appear here once their work has been imported.</p>
          )}
        </SectionCard>
      ) : null}

      {linearNotice ? (
        <Alert variant={sp.linear === "connected" ? "default" : "destructive"}>
          <ListChecksIcon />
          <AlertDescription>{linearNotice}</AlertDescription>
        </Alert>
      ) : null}
      <SectionCard
        title={
          <span className="flex items-center gap-2">
            Linear <Badge variant={badge(linearStatus)}>{linearStatus}</Badge>
          </span>
        }
        icon={ListChecksIcon}
        description="Completed Linear issues arrive as Progress in Activity, credited to the assignee. Read-only: TrueZehn never writes to Linear."
      >
        {!linearApp ? (
          <div className="flex flex-col gap-3 text-sm">
            <p>The Linear app for this TrueZehn instance hasn&apos;t been set up yet.</p>
            {user.instanceRole === "owner" ? (
              <Button asChild size="sm" className="self-start">
                <Link href="/admin#linear">Set it up in Admin</Link>
              </Button>
            ) : (
              <p className="text-muted-foreground">Ask the instance owner to register it in Admin → Integration apps.</p>
            )}
          </div>
        ) : !lin ? (
          <div className="flex flex-col gap-3 text-sm">
            <p>Connect your Linear organization. The last 12 months of completed issues import in the background; new ones arrive within about two minutes.</p>
            {isAdmin ? <ConnectLinearButton slug={slug} /> : <p className="text-muted-foreground">Ask a workspace admin to connect Linear.</p>}
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {lin.conn.lastError ? (
              <Alert variant="destructive">
                <AlertDescription>{lin.conn.lastError}</AlertDescription>
              </Alert>
            ) : null}
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
              <dt className="text-muted-foreground">Organization</dt>
              <dd>{lin.conn.accountLogin}</dd>
              <dt className="text-muted-foreground">Last sync</dt>
              <dd>{lin.conn.lastSyncAt ? fmt(lin.conn.lastSyncAt) : "Importing…"}</dd>
            </dl>
            {lin.runs.length ? (
              <ul className="flex flex-col gap-1 text-xs text-muted-foreground" aria-label="Recent Linear syncs">
                {lin.runs.map((r) => (
                  <li key={r.id}>
                    {fmt(r.startedAt)} · {r.kind === "webhooks" ? "Live updates" : r.kind === "backfill" ? "12-month import" : "Sync now"} · {r.status === "ok" ? `${r.inserted} new, ${r.skipped} already here` : r.status === "running" ? "running" : `failed: ${r.error}`}
                  </li>
                ))}
              </ul>
            ) : null}
            {isAdmin ? (
              <div className="flex flex-wrap items-center gap-2">
                <LinearSyncButton slug={slug} />
                <LinearDisconnectButton slug={slug} />
              </div>
            ) : null}
            {isAdmin ? <LinearTeamSelect slug={slug} teamId={lin.conn.teamId} teams={linTeams.map((t) => ({ id: t.id, name: t.name }))} /> : null}
            {isAdmin && lin.people.length ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium">Member mapping</p>
                <p className="text-xs text-muted-foreground">People with the same verified email are matched automatically. Unmapped work shows under Linear.</p>
                <ul className="flex flex-col divide-y">
                  {lin.people.map((p) => (
                    <LinearMapRow key={p.id} slug={slug} id={p.id} name={p.name} count={p.n} memberId={lin.links.find((l) => l.id === p.id)?.memberId ?? null} people={linPeople} />
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </SectionCard>

      {PROVIDER_IDS.map((pid, i) => (
        <ConnectorCard key={pid} slug={slug} provider={pid} appReady={PROVIDERS[pid].app ? Boolean(connApps[PROVIDERS[pid].app!]) : true} view={connViews[i]} isAdmin={isAdmin} canWrite={can(actor.role, "content.write")} authorizeHref={pid === "trello" && connApps.trello ? PROVIDERS.trello.token?.authorizeLink?.(connApps.trello.clientId) : null} isOwner={user.instanceRole === "owner"} notice={typeof sp[pid] === "string" ? (sp[pid] as string) : null} fmt={fmt} people={connPeople} teams={connTeams} notionParents={pid === "notion" ? notionParentsList : undefined} />
      ))}

      {slackNotice ? (
        <Alert variant={sp.slack === "connected" ? "default" : "destructive"}>
          <MessageSquareIcon />
          <AlertDescription>{slackNotice}</AlertDescription>
        </Alert>
      ) : null}
      <SectionCard
        title={
          <span className="flex items-center gap-2">
            Slack <Badge variant={badge(slackStatus)}>{slackStatus}</Badge>
          </span>
        }
        icon={MessageSquareIcon}
        description="Post decisions and shipped work to a Slack channel, get notifications and the Morning Brief as Slack DMs, and use /truezehn to check in, post goal updates and ask Zehn."
      >
        {!slackApp ? (
          <div className="flex flex-col gap-3 text-sm">
            <p>The Slack app for this TrueZehn instance hasn&apos;t been set up yet.</p>
            {user.instanceRole === "owner" ? (
              <Button asChild size="sm" className="self-start">
                <Link href="/admin#slack">Set it up in Admin</Link>
              </Button>
            ) : (
              <p className="text-muted-foreground">Ask the instance owner to create it in Admin → Integration apps. Slack fills it in from a manifest.</p>
            )}
          </div>
        ) : !slack ? (
          <div className="flex flex-col gap-3 text-sm">
            <p>Add TrueZehn to your Slack workspace and pick the channel for shared updates. People then connect their own Slack DMs in Settings → Notifications.</p>
            {isAdmin ? <SlackConnectButton slug={slug} /> : <p className="text-muted-foreground">Ask a workspace admin to add TrueZehn to Slack.</p>}
          </div>
        ) : (
          <ChannelDetails slug={slug} c={slack} isAdmin={isAdmin} fmt={fmt} reconnect={isAdmin ? <SlackConnectButton slug={slug} label="Reconnect or change channel" /> : null} />
        )}
      </SectionCard>

      <SectionCard
        title={
          <span className="flex items-center gap-2">
            Microsoft Teams <Badge variant={badge(teamsStatus)}>{teamsStatus}</Badge>
          </span>
        }
        icon={UsersRoundIcon}
        description="Post decisions and shipped work to a Teams channel through a Teams workflow. No Microsoft app registration needed."
      >
        {!teamsConn ? (
          isAdmin ? (
            <TeamsChannelForm slug={slug} />
          ) : (
            <p className="text-sm text-muted-foreground">Ask a workspace admin to connect a Teams channel. You can still get your own notifications in Teams from Settings → Notifications.</p>
          )
        ) : (
          <ChannelDetails slug={slug} c={teamsConn} isAdmin={isAdmin} fmt={fmt} reconnect={null} />
        )}
      </SectionCard>

      <SectionCard title="Slack and Teams setup guide" icon={BookOpenIcon}>
        <div className="grid gap-6 text-sm md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <p className="font-medium">Slack</p>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5">
              <li>
                <strong>Instance owner, once:</strong> Admin → Integration apps → <em>Create the Slack app</em>, then paste its Client ID and Client Secret.
              </li>
              <li>
                <strong>Workspace admin:</strong> here, click <em>Add to Slack</em>, pick the channel for shared updates, and click Allow.
              </li>
              <li>Choose what gets posted (decisions, shipped work). Only workspace-visible records are posted.</li>
              <li>
                <strong>Everyone:</strong> Settings → Notifications → Slack, paste your Slack member ID, then tick Slack for the categories you want.
              </li>
              <li>
                Then type <code>/truezehn checkin</code>, <code>/truezehn update</code> or <code>/truezehn ask &lt;question&gt;</code> in Slack. It acts as you, with your TrueZehn permissions.
              </li>
              <li>To stop, click Disconnect. TrueZehn revokes its Slack token; remove the app in Slack too if you like.</li>
            </ol>
          </div>
          <div className="flex flex-col gap-2">
            <p className="font-medium">Microsoft Teams</p>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5">
              <li>In Teams, open the channel, click ⋯ → <em>Workflows</em>, and choose <em>Post to a channel when a webhook request is received</em>.</li>
              <li>Name it TrueZehn, confirm the team and channel, and click Add workflow. Copy the URL Teams shows.</li>
              <li>Paste it above with the channel name. TrueZehn posts a test message to check it.</li>
              <li>
                <strong>Everyone:</strong> for your own chat, use the workflow <em>Send webhook alerts to a chat</em> and paste its URL in Settings → Notifications → Microsoft Teams.
              </li>
              <li>If the workflow is turned off or deleted, TrueZehn marks Teams disconnected and shows why. Paste a new URL to reconnect.</li>
            </ol>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="GitHub setup guide" icon={BookOpenIcon}>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
          <li>
            <strong>Instance owner, once:</strong> Admin → Integration apps → <em>Create the GitHub App</em>. GitHub opens with the app pre-filled (read-only permissions, webhooks to this site). Click Create on GitHub.
          </li>
          <li>
            <strong>Workspace admin:</strong> here, click <em>Connect GitHub</em>, choose the account or organisation, and pick repositories (or all). GitHub sends you back here.
          </li>
          <li>The last 12 months import in the background. After that, new pull requests, merges, closed issues and releases arrive within about two minutes.</li>
          <li>Map GitHub accounts to people under Member mapping. Optionally pick a team: work from private repositories is then visible only to that team.</li>
          <li>To stop, click Disconnect (imported history stays), and uninstall the app on GitHub under Settings → Applications.</li>
        </ol>
      </SectionCard>
    </>
  );
}

function badge(status: string) {
  return status === "Connected" ? "success" : status === "Needs attention" ? "destructive" : "muted";
}

function ChannelDetails({ slug, c, isAdmin, fmt, reconnect }: { slug: string; c: ChannelConnectionView; isAdmin: boolean; fmt: (d: Date) => string; reconnect: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      {c.status === "error" && c.lastError ? (
        <Alert variant="destructive">
          <AlertDescription>{c.lastError}</AlertDescription>
        </Alert>
      ) : null}
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">{c.provider === "slack" ? "Slack workspace" : "Channel"}</dt>
        <dd>{c.account}</dd>
        {c.provider === "slack" ? (
          <>
            <dt className="text-muted-foreground">Channel</dt>
            <dd>{c.channel ?? "Picked in Slack"}</dd>
          </>
        ) : null}
        <dt className="text-muted-foreground">Connected</dt>
        <dd>{fmt(c.createdAt)}</dd>
      </dl>
      {isAdmin ? (
        <>
          <ChannelEventsForm slug={slug} provider={c.provider} events={c.events} />
          <div className="flex flex-wrap items-center gap-2">
            <ChannelButtons slug={slug} provider={c.provider} />
            {reconnect}
          </div>
          {c.provider === "teams" && c.status === "error" ? <TeamsChannelForm slug={slug} /> : null}
        </>
      ) : null}
    </div>
  );
}

export default function IntegrationsPage(props: PageProps<"/w/[workspace]/integrations">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Integrations params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
