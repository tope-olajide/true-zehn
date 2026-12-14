import {
  BellRingIcon,
  BookMarkedIcon,
  BotIcon,
  DatabaseIcon,
  GitBranchIcon,
  HistoryIcon,
  LinkIcon,
  MessagesSquareIcon,
  RadarIcon,
  SparklesIcon,
  SunriseIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { SampleBrief } from "@/components/marketing/sample-brief";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { SourceBadge } from "@/components/shared/badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

// Static page: no database, no session, no AI (cost firewall rule 6).

const pillars: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: SunriseIcon,
    title: "See what moved",
    body: "A Morning Brief at the time you choose: what changed, what needs you, and what your teammates plan today. Every point links to its source.",
  },
  {
    icon: BookMarkedIcon,
    title: "Keep what you learn",
    body: "Save articles, notes, and decisions in seconds. TrueZehn links them to the goals and work they influenced, so the reasoning survives.",
  },
  {
    icon: HistoryIcon,
    title: "Remember what you achieved",
    body: "Weekly reviews, quarterly lookbacks, and a Year in Review built from real records, with every number traceable to the work behind it.",
  },
];

const steps: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: GitBranchIcon, title: "Connect", body: "GitHub, Slack, Linear, Jira and more, or start with manual capture." },
  { icon: MessagesSquareIcon, title: "Capture", body: "Quick check-ins, saved reading, decisions, and goal updates." },
  { icon: LinkIcon, title: "Connect the dots", body: "Work links to goals, learning, and the decisions behind it." },
  { icon: SparklesIcon, title: "Reflect", body: "Ask Zehn questions and get answers that cite their sources." },
];

const extras: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: BellRingIcon,
    title: "Delivered where you are",
    body: "In the app, as a browser notification, by email, or in Teams and Slack. Quiet hours and focus mode respected.",
  },
  {
    icon: BotIcon,
    title: "Agents on the team",
    body: "AI agents check in and post goal updates like teammates, and their work shows up in everyone's brief.",
  },
  {
    icon: RadarIcon,
    title: "Standing Questions",
    body: "Ask once, get a fresh answer every week, with what's new since last time highlighted.",
  },
];

const integrationGroups = [
  { id: "code", title: "Code", tools: ["GitHub", "GitLab", "Bitbucket", "Azure DevOps"] },
  { id: "planning", title: "Planning", tools: ["Jira", "Linear", "Asana", "Trello"] },
  { id: "knowledge", title: "Docs", tools: ["Confluence", "Notion"] },
  { id: "time", title: "Calendars and meetings", tools: ["Google Calendar", "Outlook Calendar", "Zoom"] },
  { id: "chat", title: "Chat", tools: ["Slack", "Microsoft Teams"] },
  { id: "delivery", title: "Delivery", tools: ["Browser push", "Email"] },
];

const chapters = [
  { kicker: "Chapter 2", title: "What you shipped", stat: "14 releases", note: "Busiest month: September" },
  { kicker: "Chapter 5", title: "Ideas that changed the work", stat: "6 decisions", note: "3 started from saved reading" },
  { kicker: "Chapter 7", title: "Goals that moved", stat: "5 of 7 goals", note: "completed or on track" },
];

export default function Home() {
  return (
    <>
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -top-40 h-[32rem] bg-[radial-gradient(ellipse_at_top,color-mix(in_oklch,var(--primary)_22%,transparent),transparent_65%)]"
          />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[1fr_minmax(0,36rem)]">
            <div className="flex flex-col items-start gap-6">
              <Badge variant="outline" className="gap-1.5">
                <SunriseIcon data-icon="inline-start" className="text-attention" aria-hidden />
                For teams who start every day here
              </Badge>
              <h1 className="font-display text-5xl leading-[1.05] tracking-tight text-balance sm:text-6xl">
                Your team&apos;s work has a story. TrueZehn helps you see it.
              </h1>
              <p className="max-w-xl text-lg text-muted-foreground">
                Every morning, a short brief tells each person what changed, what needs their attention, and what to
                focus on. Over time, TrueZehn keeps what your team decided, learned, and shipped, and turns it into the
                story of your year.
              </p>
              <div className="flex flex-wrap gap-3" id="explore">
                <Button size="lg" asChild>
                  <Link href="/register">Create your workspace</Link>
                </Button>
                <Button size="lg" variant="outline" asChild>
                  <a href="#how-it-works">See how it works</a>
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">
                Free. A username and password is all you need.{" "}
                <Link href="/sign-in" className="font-medium text-foreground underline-offset-4 hover:underline">
                  Sign in
                </Link>
              </p>
            </div>
            <div className="flex justify-center lg:justify-end">
              <SampleBrief />
            </div>
          </div>
        </section>

        {/* Pillars */}
        <section id="product" aria-labelledby="product-title" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 id="product-title" className="sr-only">
            What TrueZehn does
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {pillars.map(({ icon: Icon, title, body }) => (
              <Card key={title}>
                <CardHeader>
                  <span className="mb-2 inline-flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <CardTitle className="text-h3">{title}</CardTitle>
                  <CardDescription className="text-[0.9375rem] leading-6">{body}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section
          id="how-it-works"
          aria-labelledby="how-title"
          className="border-y bg-sidebar/60"
        >
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 id="how-title" className="text-h1 font-semibold tracking-tight">
              How TrueZehn works
            </h2>
            <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map(({ icon: Icon, title, body }, i) => (
                <li key={title} className="flex flex-col gap-2">
                  <span className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span className="font-mono">{String(i + 1).padStart(2, "0")}</span>
                    <Separator className="flex-1" />
                  </span>
                  <span className="flex items-center gap-2 font-medium">
                    <Icon className="size-4 text-primary" aria-hidden />
                    {title}
                  </span>
                  <p className="text-muted-foreground">{body}</p>
                </li>
              ))}
            </ol>
            <div className="mt-12 grid gap-4 md:grid-cols-3">
              {extras.map(({ icon: Icon, title, body }) => (
                <div key={title} className="flex gap-3 rounded-xl border bg-card p-4">
                  <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="flex flex-col gap-1">
                    <h3 className="font-medium">{title}</h3>
                    <p className="text-sm text-muted-foreground">{body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Integrations */}
        <section id="integrations" aria-labelledby="integrations-title" className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-2">
              <h2 id="integrations-title" className="text-h1 font-semibold tracking-tight">
                Your tools already know what happened. TrueZehn reads it to you.
              </h2>
              <p className="max-w-2xl text-muted-foreground">
                Merged pull requests, closed tickets, new docs and days off flow in on their own, with a year of history on day one. Nobody retypes it into a status update, and your brief is ready at the time you choose.
              </p>
            </div>
            <Button asChild variant="outline">
              <Link href="/integrations">See all integrations</Link>
            </Button>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {integrationGroups.map((g) => (
              <Link key={g.title} href={`/integrations#${g.id}`} className="flex flex-col gap-2 rounded-xl border bg-card p-4 transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                <span className="text-sm font-medium text-muted-foreground">{g.title}</span>
                <span className="flex flex-wrap gap-1.5">
                  {g.tools.map((t) => (
                    <Badge key={t} variant="outline">
                      {t}
                    </Badge>
                  ))}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Year in review preview */}
        <section id="year-in-review" aria-labelledby="yir-title" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-2">
              <h2 id="yir-title" className="text-h1 font-semibold tracking-tight">
                The year, told from the record
              </h2>
              <p className="max-w-2xl text-muted-foreground">
                The same records that feed each Morning Brief become a Year in Review. Numbers are counted, not
                guessed, and every chapter shows the work behind it.
              </p>
            </div>
            <SourceBadge source="sample" label="Sample chapters" />
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {chapters.map((c) => (
              <Card key={c.title} variant="story" className="min-h-56 justify-between">
                <CardHeader>
                  <span className="text-xs tracking-wide text-muted-foreground uppercase">{c.kicker}</span>
                  <CardTitle className="font-display text-h2 font-normal">{c.title}</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-1">
                  <span className="text-display font-semibold tracking-tight">{c.stat}</span>
                  <span className="text-sm text-muted-foreground">{c.note}</span>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Pricing teaser */}
        <section id="pricing" aria-labelledby="pricing-title" className="border-t bg-sidebar/60">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-12 sm:px-6 md:flex-row md:items-center">
            <div className="flex flex-1 flex-col gap-1">
              <h2 id="pricing-title" className="text-h2 font-semibold tracking-tight">
                Free while we test. Pro and Business are coming soon.
              </h2>
              <p className="text-muted-foreground">Every feature is free today. Paid plans with higher limits, single sign-on and SCIM are on the way.</p>
            </div>
            <div className="flex gap-2">
              <Button asChild>
                <Link href="/register">Create your workspace</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/pricing">See pricing</Link>
              </Button>
            </div>
          </div>
        </section>
        {/* Built on Netlify */}
        <section aria-labelledby="built-title" className="border-t">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-12 sm:px-6 md:flex-row md:items-center">
            <h2 id="built-title" className="text-h3 font-semibold">
              Built on Netlify
            </h2>
            <div className="grid flex-1 gap-4 sm:grid-cols-2">
              <p className="flex gap-3 text-sm text-muted-foreground">
                <SparklesIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>
                  <strong className="font-medium text-foreground">Netlify AI Gateway</strong> writes each brief, answer,
                  and recap chapter from your team&apos;s records, with sources attached.
                </span>
              </p>
              <p className="flex gap-3 text-sm text-muted-foreground">
                <DatabaseIcon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                <span>
                  <strong className="font-medium text-foreground">Netlify Database</strong> keeps the team&apos;s
                  living record: work, check-ins, goals, learning, and decisions.
                </span>
              </p>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
