import { CheckCircle2Icon, CircleIcon, PartyPopperIcon, SunriseIcon, UsersIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OnboardingProfileForm } from "@/components/people/profile-form";
import { RoutineForm } from "@/components/settings/routine-form";
import { routineValues } from "@/server/schedules/view";
import { GoalForm } from "@/components/goals/goal-forms";
import { CaptureForm } from "@/components/library/library-forms";
import { listProjects, myTeams } from "@/server/activity/service";
import { goalFormOptions } from "@/server/goals/view";
import { actorToday } from "@/server/checkins/service";
import { RoleStepForm, TeamStepForm } from "@/components/onboarding/onboarding-forms";
import { PendingButton, WorkspaceField } from "@/components/shared/form-bits";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkspaceSettingsForm } from "@/components/workspaces/workspace-settings-form";
import { onboardingSteps, shippedModules } from "@/modules/registry";
import { can } from "@/server/authz/policy";
import { getMyProfile } from "@/server/members/service";
import { finishOnboardingAction } from "@/server/onboarding/actions";
import { listTeams } from "@/server/teams/service";
import { requireWorkspace } from "@/server/workspaces/context";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Get set up" };

const stepCopy: Record<string, { title: string; description: string }> = {
  workspace: { title: "Set up the workspace", description: "Name, time zone and calendar defaults. Everyone in the workspace sees these." },
  team: { title: "Your team", description: "Teams group people, their check-ins and goals. You can belong to several." },
  role: { title: "Your role", description: "One question so the defaults fit how you work." },
  profile: { title: "About you", description: "Your time zone and hours, so reminders and teammates respect your day." },
  routine: { title: "Your morning routine", description: "When your Morning Brief arrives and when TrueZehn reminds you to check in." },
  learned: { title: "Capture something learned", description: "Save an article, a book, or a quick note about something you learned. It stays private unless you share it." },
  goal: { title: "Add a goal", description: "One thing you or your team is working towards. Updates and linked work build its journal." },
  done: { title: "You're set", description: "Your workspace is ready." },
};

async function Onboarding({ params, searchParams }: { params: PageProps<"/w/[workspace]/onboarding">["params"]; searchParams: PageProps<"/w/[workspace]/onboarding">["searchParams"] }) {
  const [{ workspace: slug }, sp] = await Promise.all([params, searchParams]);
  const { actor, workspace, user } = await requireWorkspace(slug);
  const isAdmin = can(actor.role, "workspace.update");
  const steps = onboardingSteps({ includeWorkspace: isAdmin && !workspace.onboardingCompletedAt });
  const requested = typeof sp.step === "string" ? sp.step : undefined;
  const current = steps.find((s) => s.id === requested) ?? steps[0];
  const index = steps.indexOf(current);
  const next = steps[index + 1];
  const skipHref = next ? `/w/${slug}/onboarding?step=${next.id}` : `/w/${slug}`;
  const copy = stepCopy[current.id] ?? { title: current.title, description: "" };

  let body: React.ReactNode = null;
  if (current.id === "workspace") {
    body = <WorkspaceSettingsForm slug={slug} onboarding defaults={workspace} />;
  } else if (current.id === "team") {
    const teams = await listTeams(actor);
    const mine = teams.filter((t) => t.myRole);
    const openTeams = teams.filter((t) => t.visibility === "open" && !t.myRole);
    const canCreate = can(actor.role, "teams.create");
    body = (
      <div className="flex flex-col gap-6">
        {mine.length ? (
          <p className="flex items-center gap-2 text-sm">
            <UsersIcon className="size-4 text-muted-foreground" aria-hidden />
            You&apos;re on {mine.map((t) => t.name).join(", ")}.
          </p>
        ) : null}
        {canCreate || openTeams.length ? (
          <TeamStepForm slug={slug} canCreate={canCreate} openTeams={openTeams} />
        ) : (
          <p className="text-sm text-muted-foreground">
            There are no open teams to join yet. A team lead or admin can add you to one later.
          </p>
        )}
      </div>
    );
  } else if (current.id === "role") {
    const profile = await getMyProfile(actor);
    body = <RoleStepForm slug={slug} current={profile?.jobRole ?? null} />;
  } else if (current.id === "profile") {
    const profile = await getMyProfile(actor);
    body = (
      <OnboardingProfileForm
        slug={slug}
        workspaceZone={workspace.timezone}
        defaults={{
          title: profile?.title ?? null,
          bio: profile?.bio ?? null,
          timezone: profile?.timezone ?? null,
          locale: profile?.locale ?? null,
          workingHours: profile?.workingHours ?? null,
          managerMemberId: profile?.managerMemberId ?? null,
        }}
      />
    );
  } else if (current.id === "routine") {
    const { v } = await routineValues(slug);
    body = <RoutineForm slug={slug} v={v} next={skipHref} />;
  } else if (current.id === "goal") {
    const [{ people, teams }, { today }] = await Promise.all([goalFormOptions(actor), actorToday(actor)]);
    body = (
      <GoalForm
        slug={slug}
        people={people}
        teams={teams}
        onboarding={{ nextStep: next?.id ?? "done" }}
        d={{ title: "", description: "", type: "goal", ownerMemberId: actor.memberId, teamId: teams[0]?.id ?? "", visibility: teams.length ? "team" : "workspace", progressMode: "manual", startValue: "", targetValue: "", unit: "", startDate: today, dueDate: "", cadence: "weekly" }}
      />
    );
  } else if (current.id === "learned") {
    const [teams, projects] = await Promise.all([myTeams(actor), listProjects(actor)]);
    body = <CaptureForm slug={slug} teams={teams} projects={projects} onboarding={{ nextStep: next?.id ?? "done" }} />;
  } else if (current.id === "done") {
    const briefShipped = shippedModules().some((m) => m.id === "brief");
    body = (
      <div className="flex flex-col gap-4">
        <p className="flex items-start gap-3">
          <PartyPopperIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <span>
            Thanks, {user.name.split(/\s+/)[0]}. {briefShipped ? "Your first Morning Brief is waiting." : "Invite your teammates next, so their work shows up alongside yours."}
          </span>
        </p>
        <form action={finishOnboardingAction}>
          <WorkspaceField slug={slug} />
          <PendingButton pendingLabel="Finishing…">{briefShipped ? "Open my Morning Brief" : "Go to the workspace"}</PendingButton>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-8 md:grid-cols-[14rem_1fr]">
      <nav aria-label="Setup steps">
        <ol className="flex flex-row flex-wrap gap-2 md:flex-col md:gap-1">
          {steps.map((s, i) => {
            const done = i < index;
            const active = s.id === current.id;
            return (
              <li key={s.id}>
                <Link
                  href={`/w/${slug}/onboarding?step=${s.id}`}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {done ? <CheckCircle2Icon className="size-4 text-success" aria-hidden /> : <CircleIcon className="size-4" aria-hidden />}
                  <span>
                    <span className="sr-only">Step {i + 1} of {steps.length}: </span>
                    {s.title}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>
      <Card>
        <CardHeader>
          <p className="flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            <SunriseIcon className="size-3.5" aria-hidden />
            {workspace.name} · Step {index + 1} of {steps.length}
          </p>
          <CardTitle className="text-h2">
            <h1>{copy.title}</h1>
          </CardTitle>
          <CardDescription>{copy.description}</CardDescription>
        </CardHeader>
        <CardContent>{body}</CardContent>
        {current.id !== "done" ? (
          <CardFooter className="justify-between gap-2 border-t">
            <span className="text-xs text-muted-foreground">You can change all of this later in Settings.</span>
            <Button asChild variant="ghost" size="sm">
              <Link href={skipHref}>{current.id === "workspace" ? "Keep defaults" : "Skip for now"}</Link>
            </Button>
          </CardFooter>
        ) : null}
      </Card>
    </div>
  );
}

export default function OnboardingPage(props: PageProps<"/w/[workspace]/onboarding">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Onboarding params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
