import { BellIcon, BellRingIcon, MailIcon, MessageSquareIcon, MoonIcon, SendIcon, UsersRoundIcon } from "lucide-react";
import Link from "next/link";
import { MySlackForm, MyTeamsForm, TestMine, Unlink } from "@/components/channels/channel-forms";
import { Badge } from "@/components/ui/badge";
import { channelReadiness } from "@/server/channels/deliver";
import { emailStatus, myChannelLinks, workspaceChannelViews } from "@/server/channels/service";
import { PushDevice } from "@/components/notifications/push-device";
import { listSubscriptions, pushKeys } from "@/server/push/send";
import type { Metadata } from "next";
import { Suspense } from "react";
import { HoldForm, PreferencesForm } from "@/components/notifications/controls";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { formatDate } from "@/lib/time";
import { myTeams } from "@/server/activity/service";
import { getSettings } from "@/server/notifications/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Notification preferences" };


async function Prefs({ params }: { params: PageProps<"/w/[workspace]/settings/notifications">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace, user } = await requireWorkspace(slug);
  const [s, teams, keys, devices, ready, links, emailState, channels] = await Promise.all([
    getSettings(actor),
    myTeams(actor),
    pushKeys(),
    listSubscriptions(user.id),
    channelReadiness(user.id, actor.memberId, actor.workspaceId),
    myChannelLinks(actor),
    emailStatus(user.id),
    workspaceChannelViews(actor),
  ]);
  const CONFIGURED = { in_app: true, push: Boolean(keys) && devices.length > 0, email: ready.email, teams: ready.teams, slack: ready.slack };
  const slackLink = links.find((l) => l.provider === "slack");
  const teamsLink = links.find((l) => l.provider === "teams");
  const slackWs = channels.find((c) => c.provider === "slack" && c.status === "active");
  const now = new Date();
  const fmt = (d: Date | null) => (d && d > now ? formatDate(d, workspace.dateFormat, workspace.timezone, { withTime: true }) : null);
  return (
    <>
      <SectionCard title="Notifications" icon={BellIcon} description="Choose what reaches you, where, and when.">
        <PreferencesForm slug={slug} prefs={s.prefs} configured={CONFIGURED} teams={teams} />
      </SectionCard>
      <SectionCard title="Browser push" icon={BellRingIcon} description="Notifications on this device, even when TrueZehn is closed.">
        <PushDevice
          configured={Boolean(keys)}
          testPath={`/w/${slug}/notifications`}
          devices={devices.map((d) => ({ id: d.id, label: d.label, lastSuccess: d.lastSuccessAt ? formatDate(d.lastSuccessAt, workspace.dateFormat, workspace.timezone, { withTime: true }) : null, lastError: d.lastError }))}
        />
      </SectionCard>
      <SectionCard title="Email, Slack and Teams" icon={SendIcon} description="Where your notifications and Morning Brief can reach you outside TrueZehn. Tick the channel above for each category you want there.">
        <div className="flex flex-col divide-y">
          <ChannelRow icon={MailIcon} name="Email" status={ready.email ? "Connected" : !emailState.configured ? "Not configured" : "Not connected"} why={ready.why.email}>
            {!emailState.configured ? (
              <p className="text-sm text-muted-foreground">The instance owner turns email on in Admin → Integration apps.</p>
            ) : ready.email ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>{emailState.email}</span>
                <TestMine slug={slug} channel="email" />
              </div>
            ) : (
              <Link href="/account" className="text-sm underline underline-offset-4">
                {emailState.email ? "Verify your email in Account" : "Add your email in Account"}
              </Link>
            )}
          </ChannelRow>
          <ChannelRow icon={MessageSquareIcon} name="Slack" status={ready.slack ? "Connected" : slackLink ? "Needs attention" : slackWs ? "Not connected" : "Not configured"} why={ready.why.slack}>
            {!slackWs && !slackLink ? (
              <p className="text-sm text-muted-foreground">A workspace admin adds TrueZehn to Slack first, in Integrations.</p>
            ) : slackLink && ready.slack ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>{slackLink.label}</span>
                <TestMine slug={slug} channel="slack" />
                <Unlink slug={slug} provider="slack" />
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {slackLink ? <Unlink slug={slug} provider="slack" /> : null}
                {slackWs ? <MySlackForm slug={slug} /> : null}
              </div>
            )}
          </ChannelRow>
          <ChannelRow icon={UsersRoundIcon} name="Microsoft Teams" status={ready.teams ? "Connected" : teamsLink ? "Needs attention" : "Not connected"} why={ready.why.teams}>
            {teamsLink && ready.teams ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>{teamsLink.label}</span>
                <TestMine slug={slug} channel="teams" />
                <Unlink slug={slug} provider="teams" />
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">
                  In Teams, open <em>Workflows</em>, pick <em>Send webhook alerts to a chat</em>, choose your chat with Flow bot, and copy the URL.
                </p>
                <MyTeamsForm slug={slug} />
              </div>
            )}
          </ChannelRow>
        </div>
      </SectionCard>
      <SectionCard title="Focus and snooze" icon={MoonIcon} description="Hold interruptions for a while. Notifications still collect in the centre.">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">Focus mode</p>
            <HoldForm slug={slug} what="focus" until={fmt(s.focusUntil)} />
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">Snooze everything</p>
            <HoldForm slug={slug} what="snooze" until={fmt(s.snoozedUntil)} />
          </div>
        </div>
      </SectionCard>
    </>
  );
}

function ChannelRow({ icon: Icon, name, status, why, children }: { icon: typeof MailIcon; name: string; status: string; why?: string; children: React.ReactNode }) {
  const variant = status === "Connected" ? "success" : status === "Needs attention" ? "destructive" : "muted";
  return (
    <div className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
        {name} <Badge variant={variant}>{status}</Badge>
      </p>
      {why && status !== "Connected" ? <p className="text-xs text-destructive">{why}</p> : null}
      {children}
    </div>
  );
}

export default function NotificationPrefsPage(props: PageProps<"/w/[workspace]/settings/notifications">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Prefs params={props.params} />
    </Suspense>
  );
}
