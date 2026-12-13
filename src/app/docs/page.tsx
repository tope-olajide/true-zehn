import type { Metadata } from "next";
import Link from "next/link";
import { MarketingFrame, PageIntro } from "@/components/marketing/site-footer";
import { allDocs } from "@/lib/docs";

export const metadata: Metadata = { title: "Docs", description: "Guides for every part of TrueZehn." };

export default function DocsIndex() {
  const docs = allDocs();
  return (
    <MarketingFrame>
      <PageIntro kicker="Docs" title="How to use TrueZehn">
        Start with Getting started, then read the guide for the part of TrueZehn you use most.
      </PageIntro>
      <section aria-label="Guides" className="mx-auto grid max-w-6xl gap-4 px-4 py-14 sm:px-6 md:grid-cols-2 lg:grid-cols-3">
        {docs.map((d, i) => (
          <Link key={d.slug} href={`/docs/${d.slug}`} className="group flex flex-col gap-2 rounded-xl border bg-card p-5 outline-none hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring">
            <span className="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
            <span className="text-h3 font-semibold group-hover:underline group-hover:underline-offset-4">{d.title}</span>
            <span className="text-sm text-muted-foreground">{d.summary}</span>
          </Link>
        ))}
      </section>
    </MarketingFrame>
  );
}