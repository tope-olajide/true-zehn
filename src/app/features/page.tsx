import { BellRingIcon, BookMarkedIcon, BrainIcon, ChartColumnIcon, HistoryIcon, MessageCircleQuestionIcon, MessagesSquareIcon, PlugIcon, ShieldCheckIcon, SunriseIcon, TargetIcon, TerminalIcon, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MarketingFrame, PageIntro } from "@/components/marketing/site-footer";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Features", description: "Morning Brief, check-ins, goals, learning, memory, cited answers, recaps and insights, connected to the tools your team already uses." };

// Static page: no database (cost firewall).
const groups: { icon: LucideIcon; title: string; doc: string; items: string[] }[] = [
  { icon: SunriseIcon, title: "Morning Brief", doc: "morning-brief-and-check-ins", items: ["A short brief at the time you choose: what changed, what needs you, what your team plans", "Every point links to the record behind it", "Delivered in the app, by browser push, email, Slack or Teams"] },
  { icon: MessagesSquareIcon, title: "Check-ins", doc: "morning-brief-and-check-ins", items: ["Progress, plan and blockers in a minute, from the app or Slack", "Blockers reach the person you're waiting on", "Reminders skip holidays and time off, including from your calendar"] },
  { icon: TargetIcon, title: "Goal Journals", doc: "goals", items: ["Objectives and key results with progress that rolls up", "Updates with confidence, images and AI drafts you edit", "A goal's story, written from its own updates and linked work"] },
  { icon: BookMarkedIcon, title: "Learning Library", doc: "library-and-memory", items: ["Save articles and PDFs, highlight, reflect", "AI summaries whose key ideas quote the text", "Capture from a bookmarklet, the browser extension, sharing or imports"] },
  { icon: BrainIcon, title: "Memory", doc: "library-and-memory", items: ["Decisions, lessons and processes, saved on purpose", "Newer records replace older ones without losing history", "Full-text search across everything you can see"] },
  { icon: MessageCircleQuestionIcon, title: "Ask Zehn", doc: "ask-zehn-and-search", items: ["Ask in plain English, get an answer that cites its sources", "Standing Questions answered on a schedule", "Team knowledge: blocker radar, opt-in expertise map, Start here pack"] },
  { icon: HistoryIcon, title: "Recaps", doc: "recaps-and-insights", items: ["Week, month, quarter or year, counted from records", "Story mode, compare periods, private contribution record", "Share links, PDF, Markdown and Notion export"] },
  { icon: ChartColumnIcon, title: "Insights", doc: "recaps-and-insights", items: ["Nine trends with previous-period comparisons and plain definitions", "Experiment markers, saved views, custom metrics", "Team totals only: no rankings of people"] },
  { icon: BellRingIcon, title: "Collaboration", doc: "collaboration-and-notifications", items: ["Comments, replies, reactions and @mentions on any shared record", "Mentions reach only people who can see the record", "A notification centre with preferences per channel"] },
  { icon: PlugIcon, title: "Integrations", doc: "activity-and-integrations", items: ["GitHub, GitLab, Bitbucket, Azure DevOps, Linear, Jira, Confluence, Asana, Notion, Trello, Zoom", "Slack and Microsoft Teams, including /truezehn commands", "Google and Outlook calendars for time off", "Coming soon: Shortcut, monday.com, Bugsnag"] },
  { icon: TerminalIcon, title: "API, MCP and CLI", doc: "api-mcp-and-cli", items: ["Scoped API keys, REST API and signed webhooks", "An MCP server with an agent briefing and drift check", "AI agents as teammates with their own access"] },
  { icon: ShieldCheckIcon, title: "Security and control", doc: "security-and-admin", items: ["Private, team and workspace visibility on every record", "Two-factor sign-in, access review, export, retention", "AI runs on the server and sees only what you can see"] },
];

export default function FeaturesPage() {
  return (
    <MarketingFrame>
      <PageIntro kicker="Features" title="Everything your team does, in one record you can trust.">
        TrueZehn connects daily work, goals, learning and decisions. AI helps you read it, and every AI sentence points back to the record it came from.
      </PageIntro>
      <section aria-label="Feature groups" className="mx-auto grid max-w-6xl gap-4 px-4 py-14 sm:px-6 md:grid-cols-2 lg:grid-cols-3">
        {groups.map(({ icon: Icon, title, doc, items }) => (
          <article key={title} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
            <h2 className="flex items-center gap-2 text-h3 font-semibold">
              <span className="inline-flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-4" aria-hidden />
              </span>
              {title}
            </h2>
            <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
              {items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
            <Link href={`/docs/${doc}`} className="mt-auto text-sm font-medium text-primary underline-offset-4 hover:underline">
              Read the guide<span className="sr-only"> for {title}</span>
            </Link>
          </article>
        ))}
      </section>
      <section className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-10 sm:px-6">
          <p className="text-lg">Free while TrueZehn is in testing.</p>
          <Button asChild>
            <Link href="/register">Create your workspace</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/pricing">See pricing</Link>
          </Button>
        </div>
      </section>
    </MarketingFrame>
  );
}
