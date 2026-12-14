import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarketingFrame } from "@/components/marketing/site-footer";
import { Markdown } from "@/components/shared/markdown";
import { allDocs, DOC_ORDER, getDoc } from "@/lib/docs";

export function generateStaticParams() {
  return DOC_ORDER.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/docs/[slug]">): Promise<Metadata> {
  const doc = getDoc((await params).slug);
  return doc ? { title: `${doc.title} · Docs`, description: doc.summary } : { title: "Docs" };
}

export default async function DocPage({ params }: PageProps<"/docs/[slug]">) {
  const { slug } = await params;
  const doc = getDoc(slug);
  if (!doc) notFound();
  const docs = allDocs();
  const i = docs.findIndex((d) => d.slug === slug);
  const prev = docs[i - 1];
  const next = docs[i + 1];
  return (
    <MarketingFrame>
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Guides" className="hidden lg:block">
          <ul className="sticky top-20 flex flex-col gap-0.5 text-sm">
            <li>
              <Link href="/docs" className="block rounded px-2 py-1 font-medium hover:bg-accent">
                All guides
              </Link>
            </li>
            {docs.map((d) => (
              <li key={d.slug}>
                <Link href={`/docs/${d.slug}`} aria-current={d.slug === slug ? "page" : undefined} className="block rounded px-2 py-1 text-muted-foreground hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:text-foreground">
                  {d.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <article className="flex min-w-0 flex-col gap-6">
          <p className="text-sm">
            <Link href="/docs" className="text-muted-foreground underline-offset-4 hover:underline">
              Docs
            </Link>
          </p>
          <h1 className="font-display text-4xl leading-tight tracking-tight">{doc.title}</h1>
          <Markdown text={doc.body} className="max-w-prose leading-relaxed [&_h2]:mt-6 [&_h2]:text-h2 [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:font-semibold [&_li]:my-1" />
          <nav aria-label="Previous and next guide" className="mt-6 flex flex-wrap justify-between gap-4 border-t pt-6 text-sm">
            {prev ? (
              <Link href={`/docs/${prev.slug}`} className="underline-offset-4 hover:underline">
                ← {prev.title}
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link href={`/docs/${next.slug}`} className="underline-offset-4 hover:underline">
                {next.title} →
              </Link>
            ) : null}
          </nav>
        </article>
      </div>
    </MarketingFrame>
  );
}