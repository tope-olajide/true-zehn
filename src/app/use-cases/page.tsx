import type { Metadata } from "next";
import Link from "next/link";
import { MarketingFrame, PageIntro } from "@/components/marketing/site-footer";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Use cases", description: "How engineering, product, remote and growing teams use TrueZehn." };

// Static page: no database (cost firewall).
const cases = [
  {
    id: "engineering",
    title: "Engineering teams",
    problem: "Work is spread across pull requests, tickets and chat. Standups repeat what the tools already know.",
    how: ["Connect GitHub, GitLab, Linear or Jira: merged and finished work arrives in Activity, credited to the right person", "Written check-ins replace status meetings; blockers go straight to the person you're waiting on", "Record decisions in Memory, and run the drift check before a change goes against one"],
  },
  {
    id: "product",
    title: "Product and design teams",
    problem: "Research, decisions and goals live in different places, and the reasoning gets lost.",
    how: ["Save articles and research to the Library, highlight what matters, link it to the goal it shaped", "Goal Journals show progress, confidence and the story behind each objective", "Ask Zehn answers \"why did we choose this?\" with citations"],
  },
  {
    id: "remote",
    title: "Remote and distributed teams",
    problem: "Time zones mean someone is always catching up.",
    how: ["Each person gets a Morning Brief at their own local time", "Team highlights summarise the day's check-ins, each point linked to its check-in", "Quiet hours and calendar time off are respected"],
  },
  {
    id: "leads",
    title: "Team leads",
    problem: "You need to know what's moving and what's stuck, without watching people.",
    how: ["The blocker radar shows what's waiting and on whom", "Insights compare this period with the last, with plain definitions and team totals only, never rankings", "Standing Questions bring the same answer every week, with what's new highlighted"],
  },
  {
    id: "individuals",
    title: "Everyone, at review time",
    problem: "When it's time for a review, nobody remembers what they did in March.",
    how: ["Your contribution record is built from your own records and stays private to you", "Recaps for a week, a quarter or a year, with every number traceable", "Share a read-only link or export to PDF, Markdown or Notion"],
  },
  {
    id: "agents",
    title: "Teams working with AI agents",
    problem: "Agents do real work, but nobody sees it and they don't know your team's decisions.",
    how: ["Agent teammates post check-ins and activity with their own keys and access", "The MCP server gives agents a briefing of decisions, goals and blockers", "Claude, Cursor, VS Code and Kiro connect in a few lines"],
  },
];

export default function UseCasesPage() {
  return (
    <MarketingFrame>
      <PageIntro kicker="Use cases" title="One place where the team's work makes sense.">
        Different teams start in different places. Here&apos;s how each one uses TrueZehn.
      </PageIntro>
      <nav aria-label="Use cases on this page" className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
        <ul className="flex flex-wrap gap-2 text-sm">
          {cases.map((c) => (
            <li key={c.id}>
              <a href={`#${c.id}`} className="rounded-full border px-3 py-1 hover:bg-accent">
                {c.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6">
        {cases.map((c) => (
          <section key={c.id} id={c.id} aria-labelledby={`${c.id}-title`} className="grid scroll-mt-20 gap-4 rounded-xl border bg-card p-6 md:grid-cols-[1fr_1.4fr]">
            <div className="flex flex-col gap-2">
              <h2 id={`${c.id}-title`} className="text-h2 font-semibold tracking-tight">
                {c.title}
              </h2>
              <p className="text-muted-foreground">{c.problem}</p>
            </div>
            <ul className="flex list-disc flex-col gap-2 pl-5">
              {c.how.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <section className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-10 sm:px-6">
          <p className="text-lg">Try it with your team. It&apos;s free while in testing.</p>
          <Button asChild>
            <Link href="/register">Create your workspace</Link>
          </Button>
        </div>
      </section>
    </MarketingFrame>
  );
}
