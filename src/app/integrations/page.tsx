import {
  BellRingIcon,
  BookOpenIcon,
  CalendarOffIcon,
  CheckCircle2Icon,
  CodeIcon,
  GitMergeIcon,
  KanbanSquareIcon,
  LockIcon,
  MessageSquareIcon,
  PlugZapIcon,
  RefreshCwIcon,
  SunriseIcon,
  UsersIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MarketingFrame, PageIntro } from "@/components/marketing/site-footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Integrations",
  description: "TrueZehn brings work from GitHub, Jira, Linear, Slack, Notion and more into one Morning Brief your team opens every day.",
};

// Static page: no database, no session (cost firewall rule 6). Every claim matches the connector code.

type Tool = { name: string; body: string; detail?: string };
type Group = { id: string; icon: LucideIcon; title: string; lead: string; tools: Tool[] };

const groups: Group[] = [
  {
    id: "code",
    icon: GitMergeIcon,
    title: "Code: what shipped yesterday",
    lead: "Merged work shows up in tomorrow's brief without anyone writing a status update.",
    tools: [
      {
        name: "GitHub",
        body: "Opened and merged pull requests, closed issues and published releases. Bots, drafts and issues closed as \"not planned\" are left out, so the brief shows real work.",
        detail: "One click creates the GitHub App from a manifest, with read-only permissions. New work arrives within about two minutes, and work from private repositories can be shown only to the team that owns it.",
      },
      { name: "GitLab", body: "Merged merge requests in the projects you're a member of arrive as Shipped, credited to their author.", detail: "Synced daily and whenever you click Sync now." },
      { name: "Bitbucket", body: "Merged pull requests in the connected Bitbucket workspace arrive as Shipped, credited to their author.", detail: "Synced daily and whenever you click Sync now." },
      { name: "Azure DevOps", body: "Completed pull requests in the connected Azure DevOps organization arrive as Shipped, credited to their author.", detail: "Uses the same Microsoft app as Outlook Calendar." },
    ],
  },
  {
    id: "planning",
    icon: KanbanSquareIcon,
    title: "Planning: what got done",
    lead: "Closing the ticket is the update. TrueZehn turns finished tasks into credited work.",
    tools: [
      { name: "Jira", body: "Issues moved to Done arrive as Shipped, like \"Done ENG-7: …\", with a link back and credit to the assignee.", detail: "TrueZehn registers Jira's webhooks itself and renews them before they expire, and every delivery is checked against its signature." },
      { name: "Linear", body: "Completed issues arrive in Activity, credited to the assignee.", detail: "The last 12 months import when you connect, and new ones arrive within about two minutes." },
      { name: "Asana", body: "Completed tasks arrive as Shipped, credited to the assignee.", detail: "Live updates for up to 10 projects, set up automatically when you connect, with every delivery checked against its signature." },
      { name: "Trello", body: "Cards moved to a Done, Complete, Shipped or Released list arrive as Shipped, credited to whoever moved them.", detail: "Connects with a read-only token." },
    ],
  },
  {
    id: "knowledge",
    icon: BookOpenIcon,
    title: "Docs: what the team wrote",
    lead: "New pages become part of the team's memory, searchable and askable next to the work.",
    tools: [
      { name: "Confluence", body: "New pages arrive as Progress, like \"Published 'Runbook'\", credited to the author.", detail: "One Atlassian app serves both Jira and Confluence." },
      {
        name: "Notion",
        body: "New pages you share with TrueZehn arrive as Progress. TrueZehn reads only the pages you share, nothing else.",
        detail: "It works the other way too: export any recap to a Notion page you pick.",
      },
    ],
  },
  {
    id: "time",
    icon: CalendarOffIcon,
    title: "Calendars and meetings: when people are away",
    lead: "Nobody gets a check-in reminder on their day off.",
    tools: [
      { name: "Google Calendar", body: "Your out-of-office and all-day time-off events become time off in TrueZehn, so check-in reminders and the brief skip those days.", detail: "Personal: each person connects their own calendar, and nothing else is read." },
      { name: "Outlook Calendar", body: "Events shown as Out of office, and all-day time-off events, become time off in TrueZehn, so reminders skip those days.", detail: "Personal and read-only. Synced daily, from 30 days back to 6 months ahead." },
      { name: "Zoom", body: "Cloud recordings of your meetings arrive as Progress with their share link, so meeting outcomes can be found later.", detail: "Cloud recording is a Zoom feature that depends on your Zoom plan." },
    ],
  },
  {
    id: "chat",
    icon: MessageSquareIcon,
    title: "Chat: TrueZehn where you already talk",
    lead: "Check in, update a goal or ask a question without leaving the conversation.",
    tools: [
      {
        name: "Slack",
        body: "Decisions and shipped work post to the channel you pick, and your notifications and Morning Brief can arrive as Slack DMs.",
        detail: "Type /truezehn checkin, /truezehn update or /truezehn ask <question>. It acts as you, with exactly your TrueZehn permissions. Only records the whole workspace can see are ever posted to a channel.",
      },
      { name: "Microsoft Teams", body: "Decisions and shipped work post to a Teams channel, and each person can get their notifications in their own Teams chat.", detail: "Uses a Teams workflow, so no Microsoft app registration is needed." },
    ],
  },
  {
    id: "delivery",
    icon: BellRingIcon,
    title: "Delivery: the brief, wherever you are",
    lead: "Your Morning Brief and notifications follow you, and respect your quiet hours and focus mode.",
    tools: [
      { name: "Browser push", body: "Notifications on your phone or computer, even when TrueZehn isn't open: when someone is waiting on you, or your brief is ready.", detail: "Turned on per device. Works on Android and desktop browsers, and on iPhone once TrueZehn is added to the Home Screen. No third-party account needed." },
      { name: "Email (Resend)", body: "Your Morning Brief, notifications, daily digests and invites by email, plus self-service password resets.", detail: "Only sent to an address you've confirmed with a 6-digit code." },
    ],
  },
];

const promises: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: RefreshCwIcon, title: "A year of history on day one", body: "Connecting a work tool imports its last 12 months, so your first brief, recap and Ask Zehn answer already know your team." },
  { icon: UsersIcon, title: "Work lands with the right person", body: "Most tools match people by their verified email automatically, and admins map the rest in a click. Unmatched work waits under the tool's name until it's claimed." },
  { icon: LockIcon, title: "Read-only and private by design", body: "TrueZehn never writes to your tools, except the Notion recap export you ask for. Work can be limited to one team, credentials are stored encrypted, and webhooks are checked against their signatures." },
  { icon: CheckCircle2Icon, title: "Nothing counted twice", body: "Redelivered webhooks and overlapping imports are recognised and stored once, so every number in a recap is real." },
];

export default function IntegrationsPage() {
  return (
    <MarketingFrame>
      <PageIntro kicker="Integrations" title="Your team's tools, in one brief you'll open every morning.">
        Your team already records its work in GitHub, Jira, Linear, Notion and Slack. TrueZehn brings it together, so each morning starts with what shipped, what&apos;s blocked and what needs you, without anyone retyping it into a status update.
      </PageIntro>

      <section aria-label="How the morning comes together" className="border-b bg-sidebar/60">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-6 md:grid-cols-3">
          {[
            { icon: PlugZapIcon, title: "Connect once", body: "An admin connects each tool in a few clicks. Everyone benefits from then on." },
            { icon: RefreshCwIcon, title: "Work flows in", body: "Merges, closed tickets and new pages arrive in Activity as they happen, or on the daily sync." },
            { icon: SunriseIcon, title: "Read it at breakfast", body: "Your Morning Brief turns it into a headline and three points, each linked to the record behind it." },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title} className="flex gap-3">
              <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <div className="flex flex-col gap-1">
                <h2 className="font-medium">{title}</h2>
                <p className="text-sm text-muted-foreground">{body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="mx-auto flex max-w-6xl flex-col gap-14 px-4 py-14 sm:px-6">
        {groups.map(({ id, icon: Icon, title, lead, tools }) => (
          <section key={id} id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20">
            <div className="flex flex-col gap-2">
              <h2 id={`${id}-title`} className="flex items-center gap-2 text-h2 font-semibold tracking-tight">
                <span className="inline-flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-4" aria-hidden />
                </span>
                {title}
              </h2>
              <p className="max-w-2xl text-muted-foreground">{lead}</p>
            </div>
            <ul className="mt-6 grid gap-4 md:grid-cols-2">
              {tools.map((t) => (
                <li key={t.name} className="flex flex-col gap-2 rounded-xl border bg-card p-5">
                  <h3 className="text-h3 font-semibold">{t.name}</h3>
                  <p className="text-[0.9375rem] leading-6">{t.body}</p>
                  {t.detail ? <p className="text-sm text-muted-foreground">{t.detail}</p> : null}
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section aria-labelledby="promises-title">
          <h2 id="promises-title" className="text-h2 font-semibold tracking-tight">
            Every integration works the same way
          </h2>
          <ul className="mt-6 grid gap-4 md:grid-cols-2">
            {promises.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-3 rounded-xl border p-5">
                <Icon className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
                <div className="flex flex-col gap-1">
                  <h3 className="font-medium">{title}</h3>
                  <p className="text-sm text-muted-foreground">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="builders-title" className="grid gap-6 rounded-xl border bg-sidebar/60 p-6 md:grid-cols-[1fr_auto] md:items-center">
          <div className="flex flex-col gap-2">
            <h2 id="builders-title" className="flex items-center gap-2 text-h3 font-semibold">
              <CodeIcon className="size-5 text-primary" aria-hidden />
              Your tool isn&apos;t listed?
            </h2>
            <p className="text-muted-foreground">
              Any tool that can send JSON can become a <strong className="font-medium text-foreground">custom source</strong>: map its fields once and its events appear in Activity. There&apos;s also a REST API, signed outbound webhooks, a CLI and an MCP server for AI coding tools.
            </p>
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              Coming soon: <Badge variant="muted">Shortcut</Badge> <Badge variant="muted">monday.com</Badge> <Badge variant="muted">Bugsnag</Badge>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/register">Create your workspace</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/docs/activity-and-integrations">Read the guide</Link>
            </Button>
          </div>
        </section>
      </div>
    </MarketingFrame>
  );
}
