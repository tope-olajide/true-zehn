import { SparklesIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CostStars, MyModelForm, StarLegend } from "@/components/settings/model-picker";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { myModelView } from "@/server/ai/catalog";
import { aiConfigured } from "@/server/ai/gateway";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "AI model" };

async function AiModel({ params }: { params: PageProps<"/w/[workspace]/settings/ai">["params"] }) {
  const { workspace: slug } = await params;
  const { user } = await requireWorkspace(slug);
  const v = await myModelView(user.id);
  return (
    <SectionCard title="AI model" icon={SparklesIcon} description="Choose which Netlify AI Gateway model writes your Morning Brief, Ask Zehn answers, drafts and recaps. The list comes live from Netlify.">
      <div className="flex flex-col gap-5">
        {!aiConfigured() ? <p className="text-sm text-muted-foreground">AI Gateway isn&apos;t active on this deploy, so AI features use rules-based summaries for now. Your choice applies once it is.</p> : null}
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Now using: <strong>{v.effective.label}</strong> <CostStars value={v.effective.stars} />
        </p>
        {v.pickIgnored ? <p className="text-sm text-muted-foreground">Your earlier pick is above the owner&apos;s limit or no longer offered, so the default is used.</p> : null}
        <MyModelForm models={v.options} current={v.pick} defaultId={v.defaultId} defaultLabel={v.defaultLabel} maxStars={v.policy.maxStars} />
        <div className="flex flex-col gap-2 border-t pt-4">
          <p className="text-sm font-medium">What the stars mean</p>
          <StarLegend />
          <p className="text-xs text-muted-foreground">Credits are estimated from Netlify&apos;s published token prices for a typical Morning Brief (about 3,000 words of evidence in, a short summary out) at 180 credits per US dollar. Every answer still has to cite its sources, whichever model you pick.</p>
        </div>
      </div>
    </SectionCard>
  );
}

export default function AiModelPage(props: PageProps<"/w/[workspace]/settings/ai">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AiModel params={props.params} />
    </Suspense>
  );
}
