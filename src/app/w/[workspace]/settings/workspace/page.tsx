import { Building2Icon, CalendarOffIcon } from "lucide-react";
import { HolidaysForm } from "@/components/settings/time-off";
import { formatDate } from "@/lib/time";
import { listHolidays } from "@/server/checkins/service";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { WorkspaceSettingsForm } from "@/components/workspaces/workspace-settings-form";
import { can } from "@/server/authz/policy";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Workspace settings" };

async function WorkspaceSettings({ params }: { params: PageProps<"/w/[workspace]/settings/workspace">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace } = await requireWorkspace(slug);
  if (!can(actor.role, "workspace.update")) notFound();
  const holidays = await listHolidays(actor);
  return (
    <>
      <SectionCard title="Workspace" icon={Building2Icon} description="Admins and owners can change these.">
        <WorkspaceSettingsForm slug={slug} defaults={workspace} />
      </SectionCard>
      <SectionCard title="Holidays" icon={CalendarOffIcon} description="Days off for everyone. Check-ins skip them.">
        <HolidaysForm slug={slug} holidays={holidays.map((h) => ({ ...h, label: formatDate(`${h.holidayDate}T12:00:00Z`, workspace.dateFormat, "UTC") }))} />
      </SectionCard>
    </>
  );
}

export default function WorkspaceSettingsPage(props: PageProps<"/w/[workspace]/settings/workspace">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WorkspaceSettings params={props.params} />
    </Suspense>
  );
}
