import { CalendarRangeIcon } from "lucide-react";
import Link from "next/link";
import { Wordmark } from "@/components/shell/wordmark";
import { MARKETING_LINKS, SiteHeader } from "./site-header";

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 text-sm text-muted-foreground sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Wordmark className="text-foreground" />
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {MARKETING_LINKS.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="underline-offset-4 hover:text-foreground hover:underline">
                    {l.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/docs/security-and-admin" className="underline-offset-4 hover:text-foreground hover:underline">
                  Security
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <span className="flex items-center gap-1.5">
            <CalendarRangeIcon className="size-4" aria-hidden />
            Built for Netlify Unwrapped 2026 · free while in testing
          </span>
          <span className="sm:ml-auto">MIT licensed</span>
        </div>
      </div>
    </footer>
  );
}

/** Shared frame for marketing pages: skip link, header, main, footer. Static (no database). */
export function MarketingFrame({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}

export function PageIntro({ kicker, title, children }: { kicker: string; title: string; children: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden border-b">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-40 h-[28rem] bg-[radial-gradient(ellipse_at_top,color-mix(in_oklch,var(--primary)_18%,transparent),transparent_65%)]" />
      <div className="relative mx-auto flex max-w-6xl flex-col gap-4 px-4 py-14 sm:px-6 md:py-20">
        <p className="text-sm font-medium tracking-wide text-primary uppercase">{kicker}</p>
        <h1 className="max-w-3xl font-display text-4xl leading-tight tracking-tight text-balance sm:text-5xl">{title}</h1>
        <div className="max-w-2xl text-lg text-muted-foreground">{children}</div>
      </div>
    </section>
  );
}
