import { HistoryIcon, SunriseIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { RoutineForm, TestBriefButton } from "@/components/settings/routine-form";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { routineValues } from "@/server/schedules/view";

export const metadata: Metadata = { title: "Morning routine" };

const KIND_LABEL = { brief: "Morning Brief", checkin_reminder: "Check-in reminder", weekly_planning: "Weekly planning" } as const;

async function Routine({ params }: { params: PageProps<"/w/[workspace]/settings/routine">["params"] }) {
  const { workspace: slug } = await params;
  const { v, runs } = await routineValues(slug);
  return (
    <>
      <SectionCard title="Morning routine" icon={SunriseIcon} description="When your brief is written and when TrueZehn nudges you." action={<TestBriefButton slug={slug} />}>
        <RoutineForm slug={slug} v={v} />
      </SectionCard>
      <SectionCard title="Delivery history" icon={HistoryIcon} description="Your last 20 scheduled runs and what happened.">
        {runs.length ? (
          <ul className="flex flex-col gap-1 text-sm">
            {runs.map((r) => (
              <li key={r.id}>
                <span className="font-medium">{KIND_LABEL[r.kind as keyof typeof KIND_LABEL]}</span> <span className="text-muted-foreground">· {r.when} · {r.status === "sent" ? "Sent" : r.status === "skipped" ? "Skipped" : r.status === "error" ? "Failed" : "Running"}{r.detail ? ` (${r.detail})` : ""}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing has run yet. Your first scheduled brief appears here.</p>
        )}
      </SectionCard>
    </>
  );
}

export default function RoutinePage(props: PageProps<"/w/[workspace]/settings/routine">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Routine params={props.params} />
    </Suspense>
  );
}
