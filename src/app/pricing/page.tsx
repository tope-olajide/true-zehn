import { CheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MarketingFrame, PageIntro } from "@/components/marketing/site-footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Pricing", description: "TrueZehn is free while it's in testing. Pro and Business plans are coming soon." };

// Static page: no database (cost firewall).
const plans = [
  {
    name: "Free",
    status: "Available now",
    price: "$0",
    note: "While TrueZehn is in testing",
    blurb: "Everything in TrueZehn, for teams trying it out now.",
    features: [
      "Morning Brief, check-ins, Activity and Goal Journals",
      "Learning Library, Memory, Search and Ask Zehn",
      "Recaps, Insights, Standing Questions and Team knowledge",
      "All integrations, the API, webhooks, MCP server and CLI",
      "Two-factor sign-in, export, retention and access review",
      "A daily AI limit per person to keep things fair",
    ],
    cta: { href: "/register", label: "Create your workspace" },
  },
  {
    name: "Pro",
    status: "Coming soon",
    price: "Price to be announced",
    note: "For teams using TrueZehn every day",
    blurb: "Everything in Free, with more room to grow.",
    features: ["Higher AI limits for briefs, answers and recaps", "Longer history and larger imports", "More Standing Questions and custom metrics", "Priority email support"],
    cta: null,
  },
  {
    name: "Business",
    status: "Coming soon",
    price: "Price to be announced",
    note: "For organisations with security requirements",
    blurb: "Everything in Pro, plus controls for larger organisations.",
    features: ["Single sign-on (SAML or OIDC)", "SCIM user provisioning", "Per-workspace AI controls", "Admin support and onboarding help"],
    cta: null,
  },
];

const faqs = [
  { q: "Is TrueZehn really free?", a: "Yes. While TrueZehn is in testing, every feature is free. A daily AI limit per person keeps the service fair for everyone." },
  { q: "When do paid plans start?", a: "Pro and Business are coming soon. Prices will be announced on this page before they start, and nothing changes for your workspace without notice." },
  { q: "What happens to my data when paid plans launch?", a: "Your workspace and its records stay yours. You can export everything as JSON at any time from Settings → Data and access." },
  { q: "Are the Pro and Business features available today?", a: "The features listed under Pro and Business are planned, not available yet. Single sign-on and SCIM are among them." },
];

export default function PricingPage() {
  return (
    <MarketingFrame>
      <PageIntro kicker="Pricing" title="Free while we test. Paid plans are on the way.">
        TrueZehn is in its testing phase: every feature is free today. We&apos;re preparing Pro and Business plans for teams that rely on it daily.
      </PageIntro>
      <section aria-label="Plans" className="mx-auto grid max-w-6xl gap-4 px-4 py-14 sm:px-6 lg:grid-cols-3">
        {plans.map((p) => (
          <Card key={p.name} className={p.cta ? "border-primary/50 ring-1 ring-primary/30" : undefined}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-h2">{p.name}</CardTitle>
                <Badge variant={p.cta ? "success" : "muted"}>{p.status}</Badge>
              </div>
              <CardDescription>{p.blurb}</CardDescription>
              <p className="pt-2">
                <span className="font-display text-4xl tracking-tight">{p.price}</span>
              </p>
              <p className="text-sm text-muted-foreground">{p.note}</p>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-2 text-sm" aria-label={`${p.name} includes`}>
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    {f}
                  </li>
                ))}
              </ul>
            </CardContent>
            <CardFooter className="mt-auto">
              {p.cta ? (
                <Button asChild className="w-full">
                  <Link href={p.cta.href}>{p.cta.label}</Link>
                </Button>
              ) : (
                <Button disabled variant="outline" className="w-full" aria-label={`${p.name}: coming soon`}>
                  Coming soon
                </Button>
              )}
            </CardFooter>
          </Card>
        ))}
      </section>
      <section aria-labelledby="pricing-faq" className="border-t bg-sidebar/60">
        <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
          <h2 id="pricing-faq" className="text-h1 font-semibold tracking-tight">
            Questions
          </h2>
          <dl className="mt-6 flex flex-col gap-6">
            {faqs.map((f) => (
              <div key={f.q}>
                <dt className="font-medium">{f.q}</dt>
                <dd className="mt-1 text-muted-foreground">{f.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </MarketingFrame>
  );
}
