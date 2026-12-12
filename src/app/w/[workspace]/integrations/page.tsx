import { BookOpenIcon, GitPullRequestIcon, UsersIcon } from "lucide-react";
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

      <SectionCard title="Setup guide" icon={BookOpenIcon}>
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

export default function IntegrationsPage(props: PageProps<"/w/[workspace]/integrations">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Integrations params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
