import { ActivityIcon, BatteryLowIcon, ExternalLinkIcon, KeyRoundIcon, PlugIcon, SparklesIcon, UserPlusIcon } from "lucide-react";
import { GithubAdminPanel } from "@/components/integrations/github-admin";
import { PushAdmin } from "@/components/notifications/push-device";
import { pushAppStatus } from "@/server/push/send";
import { EmailAdmin, SlackAdmin } from "@/components/channels/channel-forms";
import { appStatus } from "@/server/channels/config";
import { headers } from "next/headers";

async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  return `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
}
import { githubAppStatus } from "@/server/github/service";
import { LinearAdmin } from "@/components/integrations/linear-connection";
import { ConnectorAppForm } from "@/components/integrations/connector-forms";
import { APP_IDS, APPS, PROVIDERS } from "@/server/connectors/registry";
import { connectorApps, connectorRedirect, connectorWebhook, notionVerificationToken } from "@/server/connectors/service";
import { linearAppStatus, linearRedirect, linearWebhookUrl } from "@/server/linear/service";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AiLimitsForm, HealthPanel, LowPowerForm, ResetLinkForm, SignupLimitsForm } from "@/components/admin/admin-panels";
import { Progress } from "@/components/ui/progress";
import { aiConfigured } from "@/server/ai/gateway";
import { modelOptions, modelPolicy } from "@/server/ai/catalog";
import { ModelPolicyForm, StarLegend } from "@/components/settings/model-picker";
import { recentAiProblems, usageSummary } from "@/server/ai/usage";
import { Badge } from "@/components/ui/badge";
import { listRecentResetLinks } from "@/server/admin/reset-links";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Button } from "@/components/ui/button";
import { and, count, eq, gte } from "drizzle-orm";
import { getDb } from "@/server/db";
import { instanceSettings, user } from "@/server/db/schema";
import { utcDayStart } from "@/server/auth/rules";
import { requireOwner } from "@/server/auth/session";
import { readFlags } from "@/server/platform/flags";

export const metadata: Metadata = { title: "Instance admin", robots: { index: false } };

async function Admin({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  const sp = await searchParams;
  await requireOwner();
  const db = getDb();
  const base = and(eq(user.instanceRole, "user"), eq(user.isJudge, false), eq(user.isDemoPersona, false), eq(user.memberType, "human"));
  const [[settings], [total], [today], flags, resetLinks] = await Promise.all([
    db.select({ limits: instanceSettings.limits }).from(instanceSettings).limit(1),
    db.select({ n: count() }).from(user).where(base),
    db.select({ n: count() }).from(user).where(and(base, gte(user.createdAt, utcDayStart(new Date())))),
    readFlags(),
    listRecentResetLinks(),
  ]);
  const [usage, githubApp, push, email, slack, linearApp, connApps, notionToken, origin, models, policy, problems] = await Promise.all([usageSummary(), githubAppStatus(), pushAppStatus(), appStatus("resend"), appStatus("slack"), linearAppStatus(), connectorApps(), notionVerificationToken().catch(() => null), siteOrigin(), modelOptions(), modelPolicy(), recentAiProblems()]);
  const githubParam = typeof sp.github === "string" ? sp.github : null;
  const githubNotice =
    githubParam === "created"
      ? "GitHub App created. Workspace admins can now connect it from Integrations."
      : githubParam === "expired"
        ? "That GitHub setup link expired or wasn't started here. Start again below."
        : githubParam === "failed" || githubParam === "missing-code"
          ? "GitHub didn't finish creating the app. Try again below."
          : null;
  const now = new Date();
  const limits = settings?.limits ?? { dailySignups: 2, totalSignups: 15 };

  return (
    <>
      <PageHeader
        title="Instance admin"
        description="Owner-only controls for this TrueZehn instance: health, sign-up limits, cost controls and password resets."
        actions={
          <Button asChild variant="outline" size="sm">
            <a href="https://app.netlify.com/teams/tope-olajide/billing" target="_blank" rel="noreferrer">
              Netlify usage
              <ExternalLinkIcon data-icon="inline-end" />
            </a>
          </Button>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <SectionCard className="lg:col-span-2" title="Platform health" icon={ActivityIcon} description="Live checks of the Netlify primitives this instance depends on.">
          <HealthPanel />
        </SectionCard>
        <SectionCard title="Public sign-ups" icon={UserPlusIcon} description="Caps protect the Free plan's 300 monthly credits.">
          <SignupLimitsForm daily={limits.dailySignups} total={limits.totalSignups} used={{ today: today.n, total: total.n }} />
        </SectionCard>
        <SectionCard title="Cost controls" icon={BatteryLowIcon} description="Turn on if credit usage passes the thresholds in the credit budget.">
          <LowPowerForm on={flags.lowPower} />
        </SectionCard>
        <div id="integrations" className="scroll-mt-20 lg:col-span-2">
          <SectionCard title="Integration apps" icon={PlugIcon} description="Apps the instance owns. Workspaces connect to them from their Integrations page.">
            <div className="flex flex-col gap-4">
              {githubNotice ? (
                <p className="text-sm" role="status">
                  {githubNotice}
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground">Microsoft Teams needs no app here: workspace admins and members paste a Teams Workflows webhook in their own settings.</p>
              <GithubAdminPanel app={githubApp ? { ...githubApp, createdAt: githubApp.createdAt.toISOString() } : null} />
              <div className="border-t pt-4">
                <PushAdmin configured={Boolean(push)} created={push ? push.createdAt.toISOString().slice(0, 10) : null} />
              </div>
              <div id="email" className="scroll-mt-20 border-t pt-4">
                <EmailAdmin from={email?.appId ?? null} since={email ? email.createdAt.toISOString().slice(0, 10) : null} />
              </div>
              <div id="slack" className="scroll-mt-20 border-t pt-4">
                <SlackAdmin configured={Boolean(slack)} htmlUrl={slack?.htmlUrl ?? null} redirectUrl={`${await siteOrigin()}/api/integrations/slack/callback`} />
              </div>
              {APP_IDS.map((app) => {
                const def = PROVIDERS[APPS[app].providers[0]];
                const all = APPS[app].providers.flatMap((pid) => [...(PROVIDERS[pid].oauth ? [{ label: `${PROVIDERS[pid].label} callback URL`, value: connectorRedirect(origin, pid) }] : [{ label: "Allowed origin", value: origin }]), ...(PROVIDERS[pid].webhook && pid !== "jira" && pid !== "asana" ? [{ label: `${PROVIDERS[pid].label} webhook URL`, value: connectorWebhook(origin, pid) }] : [])]);
                const urls = all.filter((u, i) => all.findIndex((x) => x.value === u.value) === i).map((u) => (all.filter((x) => x.value === u.value).length > 1 ? { ...u, label: "Callback URL" } : u));
                return (
                  <div key={app} id={app} className="scroll-mt-20 border-t pt-4">
                    <ConnectorAppForm app={app} label={APPS[app].label} configured={Boolean(connApps[app])} steps={def.setup.steps} consoleUrl={def.setup.consoleUrl} urls={urls} notionToken={app === "notion" ? notionToken : undefined} />
                  </div>
                );
              })}
              <div id="linear" className="scroll-mt-20 border-t pt-4">
                <LinearAdmin configured={Boolean(linearApp)} redirectUrl={linearRedirect(await siteOrigin())} webhookUrl={linearWebhookUrl(await siteOrigin())} />
              </div>
            </div>
          </SectionCard>
        </div>
        <SectionCard
          className="lg:col-span-2"
          title="Usage & limits"
          icon={SparklesIcon}
          description="Estimated from token counts at Netlify's rate of 180 credits per US dollar. Netlify's usage page is the source of truth."
        >
          <div className="grid gap-6 md:grid-cols-2">
            <div className="flex flex-col gap-3">
              <p className="text-sm">
                AI Gateway on this deploy:{" "}
                {aiConfigured() ? <Badge variant="success">Active</Badge> : <Badge variant="muted">Not active</Badge>}
              </p>
              <div className="flex flex-col gap-1">
                <p className="text-sm">
                  This month: <strong>{usage.monthCredits.toFixed(2)}</strong> of {usage.limits.monthlyAiCredits} AI credits ({usage.monthCalls} calls; {usage.todayCalls} today)
                </p>
                <Progress value={usage.limits.monthlyAiCredits ? Math.min(100, (usage.monthCredits / usage.limits.monthlyAiCredits) * 100) : 100} aria-label="Monthly AI budget used" />
              </div>
              <p className="text-xs text-muted-foreground">
                Skipped or fallback this month: {(usage.byStatus.blocked ?? 0) + (usage.byStatus.error ?? 0) + (usage.byStatus.rejected ?? 0)} (blocked {usage.byStatus.blocked ?? 0}, failed {usage.byStatus.error ?? 0}, rejected by the evidence check {usage.byStatus.rejected ?? 0}). Briefs fall back to the rules-based summary whenever AI isn&apos;t used.
              </p>
            </div>
            <AiLimitsForm perDay={usage.limits.aiActionsPerUserPerDay} monthly={usage.limits.monthlyAiCredits} />
          </div>
          {problems.length ? (
            <div className="mt-6 flex flex-col gap-2 border-t pt-4">
              <p className="text-sm font-medium">Recent AI calls that weren&apos;t used</p>
              <ul className="flex flex-col gap-1 text-xs text-muted-foreground" aria-label="Recent AI problems">
                {problems.map((p, i) => (
                  <li key={i}>
                    {p.at.toISOString().slice(0, 16).replace("T", " ")} UTC · {p.feature} · {p.model ?? "no model"} · {p.status}
                    {p.detail ? `: ${p.detail}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div id="ai-model" className="mt-6 flex scroll-mt-20 flex-col gap-3 border-t pt-4">
            <p className="text-sm font-medium">AI models</p>
            <p className="text-xs text-muted-foreground">People pick their own model in Settings → AI model, up to the limit here. The list and prices come live from Netlify AI Gateway ({models.length} text models on this deploy).</p>
            <ModelPolicyForm models={models} defaultModel={policy.defaultModel} maxStars={policy.maxStars} />
            <StarLegend />
          </div>
        </SectionCard>
        <SectionCard
          className="lg:col-span-2"
          title="Password reset links"
          icon={KeyRoundIcon}
          description={
            email
              ? "Email is on: people with a verified email can reset their own password from the sign-in page. For everyone else, hand over a one-time link."
              : "Accounts don't need an email, so you hand people a one-time link instead. Self-service email resets switch on once email is configured above."
          }
        >
          <div className="flex flex-col gap-6">
            <ResetLinkForm />
            {resetLinks.length ? (
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Person</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {resetLinks.map((l) => (
                      <TableRow key={l.id}>
                        <TableCell>
                          {l.name} {l.username ? <span className="text-muted-foreground">@{l.username}</span> : null}
                        </TableCell>
                        <TableCell>
                          <time dateTime={l.createdAt.toISOString()}>{l.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC</time>
                        </TableCell>
                        <TableCell>
                          {l.usedAt ? (
                            <Badge variant="success">Used</Badge>
                          ) : l.expiresAt <= now ? (
                            <Badge variant="muted">Expired or replaced</Badge>
                          ) : (
                            <Badge variant="attention">Waiting</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : null}
          </div>
        </SectionCard>
      </div>
    </>
  );
}

export default function AdminPage(props: PageProps<"/admin">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Admin searchParams={props.searchParams} />
    </Suspense>
  );
}
