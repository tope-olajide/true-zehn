import { AwardIcon, EyeIcon, HistoryIcon } from "lucide-react";
import { RecapBuilder, type BuilderValues } from "@/components/recaps/recap-forms";
import { BigNumber, Moments } from "@/components/recaps/recap-view";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { actorToday } from "@/server/checkins/service";
import { periodKinds, type PeriodKind } from "@/server/db/schema/recaps";
import { isInsufficient, periodLabel, periodRange } from "@/server/recaps/rules";
import { previewRecap, type Audience } from "@/server/recaps/service";
import { builderOptions, evidenceTitles } from "@/server/recaps/view";
import type { Actor } from "@/server/workspaces/service";

const UUID = /^[0-9a-f-]{36}$/;

/** Shared builder page for recaps and the contribution record, with an optional preview. */
export async function BuilderPage({ actor, slug, weekStart, sp, kind }: { actor: Actor; slug: string; weekStart: number; sp: Record<string, string | string[] | undefined>; kind: "recap" | "contribution" }) {
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const [opts, { today }] = await Promise.all([builderOptions(actor), actorToday(actor)]);
  const v: BuilderValues = {
    period: (periodKinds as readonly string[]).includes(s("period")) ? s("period") : kind === "contribution" ? "ytd" : "week",
    from: s("from"),
    to: s("to"),
    subjectType: kind === "contribution" ? "person" : ["person", "team", "project", "workspace"].includes(s("subjectType")) ? s("subjectType") : "person",
    subjectId: UUID.test(s("subjectId")) ? s("subjectId") : "",
    audience: kind === "contribution" ? "private" : s("audience") || "private",
  };
  let preview: Awaited<ReturnType<typeof previewRecap>> | null = null;
  let previewError: string | null = null;
  let titles = new Map<string, string>();
  let label = "";
  if (s("preview") === "1") {
    try {
      const period = periodRange(v.period as PeriodKind, today, weekStart, v.period === "custom" ? { from: v.from, to: v.to } : undefined);
      label = periodLabel(period);
      const audience: Audience = v.audience === "workspace" ? { type: "workspace" } : v.audience.startsWith("team:") ? { type: "team", teamId: v.audience.slice(5) } : { type: "private" };
      preview = await previewRecap(actor, { subjectType: v.subjectType as "person", subjectId: v.subjectId || null, period, audience });
      titles = await evidenceTitles(actor, preview.metrics.flatMap((m) => m.evidence));
    } catch (e) {
      previewError = e instanceof Error ? e.message : "Couldn't preview.";
    }
  }
  return (
    <>
      <PageHeader
        title={kind === "contribution" ? "Contribution record" : "New recap"}
        description={
          kind === "contribution"
            ? "Your own evidence-backed record of what you did: private to you, exportable as Markdown. Choose Year to date or This year for your personal year in review."
            : "Choose the period, who it's about, and who can see it. Numbers are counted only from records that whole audience can see."
        }
      />
      <SectionCard title="Build" icon={kind === "contribution" ? AwardIcon : HistoryIcon}>
        <RecapBuilder slug={slug} v={v} kind={kind} {...opts} />
      </SectionCard>
      {previewError ? (
        <Alert variant="destructive">
          <AlertDescription>{previewError}</AlertDescription>
        </Alert>
      ) : null}
      {preview ? (
        <SectionCard title={`Preview: ${preview.subject.name}, ${label}`} icon={EyeIcon} description={isInsufficient(preview.metrics, preview.moments) ? "Not much happened in this period. Generating will show the numbers without a story." : "What the recap will be built from. Nothing is saved yet."}>
          {preview.metrics.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {preview.metrics.map((m) => (
                <BigNumber key={m.key} slug={slug} m={m} titles={titles} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No records in this period.</p>
          )}
          {preview.moments.length ? (
            <div className="mt-5">
              <Moments slug={slug} moments={preview.moments} />
            </div>
          ) : null}
        </SectionCard>
      ) : null}
    </>
  );
}
