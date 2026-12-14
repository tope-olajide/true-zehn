import type { Metadata } from "next";
import Link from "next/link";
import { MarketingFrame, PageIntro } from "@/components/marketing/site-footer";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "About", description: "Why TrueZehn exists, the principles behind it, and where it's going." };

// Static page: no database (cost firewall).
const principles = [
  { title: "Evidence first", body: "Numbers are counted from records, not guessed. Every AI sentence cites the records it came from, and an answer that cites something unknown is rejected." },
  { title: "Private by default where it matters", body: "Every record is private, team or workspace. AI, notifications, webhooks and exports only ever see what the reader is allowed to see. Reflections and energy in check-ins stay yours." },
  { title: "No surveillance", body: "Insights show team totals and trends, never rankings of people. Nothing is counted from keystrokes or message volume." },
  { title: "Your data is yours", body: "Export the whole workspace at any time, set retention, and delete it when you want." },
];

export default function AboutPage() {
  return (
    <MarketingFrame>
      <PageIntro kicker="About" title="Teams forget. TrueZehn remembers, with receipts.">
        TrueZehn started from a simple frustration: the work a team does every day disappears into tools, chats and meetings. By review time, or when a new person joins, the reasons behind decisions are gone.
      </PageIntro>
      <section className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1fr_1.2fr]">
        <div className="flex flex-col gap-4">
          <h2 className="text-h1 font-semibold tracking-tight">What it is</h2>
          <p className="text-muted-foreground">
            A daily briefing and long-term memory for teams. Each morning it tells you what changed and what needs you. Over months, it keeps what the team decided, learned and shipped, and turns it into recaps you can trust.
          </p>
          <p className="text-muted-foreground">
            It&apos;s built on Netlify: Netlify Database holds the record, Netlify AI Gateway writes the briefs, answers and recap chapters, and Blobs and Async Workloads keep it fast and inexpensive to run. It was first built for Netlify Unwrapped 2026.
          </p>
          <h2 className="pt-4 text-h1 font-semibold tracking-tight">Where it&apos;s going</h2>
          <p className="text-muted-foreground">
            TrueZehn is in testing and free for now. Pro and Business plans are coming soon, with higher limits, single sign-on and SCIM. See{" "}
            <Link href="/pricing" className="underline underline-offset-4">
              pricing
            </Link>
            .
          </p>
          <h2 className="pt-4 text-h1 font-semibold tracking-tight">Feedback</h2>
          <p className="text-muted-foreground">
            Found a bug or have an idea? Open an issue on{" "}
            <a href="https://github.com/tope-olajide/true-zehn/issues" className="underline underline-offset-4" rel="noreferrer noopener" target="_blank">
              GitHub
            </a>
            . The code is open source under the MIT license.
          </p>
        </div>
        <div className="flex flex-col gap-4">
          <h2 className="text-h1 font-semibold tracking-tight">Principles</h2>
          {principles.map((p) => (
            <div key={p.title} className="rounded-xl border bg-card p-5">
              <h3 className="font-semibold">{p.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{p.body}</p>
            </div>
          ))}
          <Button asChild className="self-start">
            <Link href="/register">Create your workspace</Link>
          </Button>
        </div>
      </section>
    </MarketingFrame>
  );
}
