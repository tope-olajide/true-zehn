import { HistoryIcon, MessagesSquareIcon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CheckinPanel } from "@/components/checkins/checkin-panel";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time";
import { can } from "@/server/authz/policy";
import { skipReason, STATE_LABELS } from "@/server/checkins/rules";
import { actorToday, myCheckinDay } from "@/server/checkins/service";
import { listMembers } from "@/server/members/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Check-ins" };

async function Checkins({ params }: { params: PageProps<"/w/[workspace]/check-ins">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  const { today } = await actorToday(actor);
  const [day, members] = await Promise.all([myCheckinDay(actor, today), listMembers(actor)]);
  const c = day.current;
  const team = day.teams.find((t) => t.id === c?.teamId) ?? day.teams[0];
  const skip = skipReason(today, { teamDays: team?.checkinDays ?? [1, 2, 3, 4, 5], holidays: day.ctx.holidays, leave: day.ctx.leave });
  const canWrite = can(actor.role, "content.write");

  return (
    <>
      <PageHeader
        title="Check-ins"
        description={`Your check-in for ${formatDate(`${today}T12:00:00Z`, workspace.dateFormat, "UTC")}${team ? ` · ${team.name} checks in by ${team.checkinDueTime}` : ""}.`}
        actions={
          day.teams.length ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/w/${slug}/check-ins/team?team=${day.teams[0].id}`}>
                <UsersIcon data-icon="inline-start" />
                Team view
              </Link>
            </Button>
          ) : undefined
        }
      />
      {skip && !c ? (
        <Alert>
          <MessagesSquareIcon />
          <AlertTitle>{STATE_LABELS[skip]}</AlertTitle>
          <AlertDescription>You can still check in if you&apos;re working today.</AlertDescription>
        </Alert>
      ) : null}
      <SectionCard title="Today" icon={MessagesSquareIcon} description="Shared parts go to your team. Private reflection stays with you.">
        {canWrite ? (
          <CheckinPanel
            status={c?.status ?? null}
            submitted={
              c?.status === "submitted"
                ? { teamId: c.teamId, progress: c.progress, plan: c.plan, blockers: c.blockers, learning: c.learning, reflection: c.reflection, energy: c.energy, visibility: c.visibility }
                : null
            }
            privateFields={{ reflection: c?.reflection ?? null, energy: c?.energy ?? null }}
            form={{
              slug,
              date: today,
              teams: day.teams.map((t) => ({ id: t.id, name: t.name })),
              people: members.filter((m) => m.status === "active" && m.memberId !== actor.memberId).map((m) => ({ memberId: m.memberId, name: m.name })),
              followUp: c?.status === "submitted" ? [] : day.followUp.filter((f) => f.state === "open").map((f) => ({ id: f.id, text: f.text })),
              questions: day.questions,
              answers: Object.fromEntries(day.answers.map((a) => [a.questionId, a.answer])),
              suggestions: day.suggestions.filter((s) => s.visibility !== "private"),
              attached: c?.status === "submitted" ? day.attached : null,
              defaults: {
                teamId: c?.teamId ?? day.teams[0]?.id ?? null,
                progress: c?.progress ?? null,
                plan: c?.plan ?? null,
                blockers: c?.blockers ?? [],
                learning: c?.learning ?? null,
                reflection: c?.reflection ?? null,
                energy: c?.energy ?? null,
                visibility: c?.visibility ?? "team",
              },
            }}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Read-only members can read team check-ins but don&apos;t submit their own.</p>
        )}
      </SectionCard>
      {day.history.length ? (
        <SectionCard title="Your history" icon={HistoryIcon} description="Your last 14 check-ins.">
          <ul className="flex flex-col divide-y">
            {day.history.map((h) => (
              <li key={h.id} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-start sm:gap-4">
                <span className="w-32 shrink-0 text-sm font-medium">{formatDate(`${h.checkinDate}T12:00:00Z`, workspace.dateFormat, "UTC")}</span>
                {h.status === "submitted" ? (
                  <span className="text-sm whitespace-pre-line text-muted-foreground">{[h.progress, h.plan ? `Plan: ${h.plan}` : null].filter(Boolean).join("\n") || "Checked in"}</span>
                ) : (
                  <Badge variant="muted">{h.status === "not_working" ? "Not working" : "Snoozed, no check-in"}</Badge>
                )}
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}
    </>
  );
}

export default function CheckinsPage(props: PageProps<"/w/[workspace]/check-ins">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Checkins params={props.params} />
    </Suspense>
  );
}
