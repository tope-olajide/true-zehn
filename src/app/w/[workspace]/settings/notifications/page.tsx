import { BellIcon, BellRingIcon, MoonIcon } from "lucide-react";
import { PushDevice } from "@/components/notifications/push-device";
import { listSubscriptions, pushKeys } from "@/server/push/send";
import type { Metadata } from "next";
import { Suspense } from "react";
import { HoldForm, PreferencesForm } from "@/components/notifications/controls";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { formatDate } from "@/lib/time";
import { myTeams } from "@/server/activity/service";
import { getSettings } from "@/server/notifications/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Notification preferences" };


async function Prefs({ params }: { params: PageProps<"/w/[workspace]/settings/notifications">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace, user } = await requireWorkspace(slug);
  const [s, teams, keys, devices] = await Promise.all([getSettings(actor), myTeams(actor), pushKeys(), listSubscriptions(user.id)]);
  // Email, Teams and Slack become configured in Task 16.
  const CONFIGURED = { in_app: true, push: Boolean(keys) && devices.length > 0, email: false, teams: false, slack: false };
  const now = new Date();
  const fmt = (d: Date | null) => (d && d > now ? formatDate(d, workspace.dateFormat, workspace.timezone, { withTime: true }) : null);
  return (
    <>
      <SectionCard title="Notifications" icon={BellIcon} description="Choose what reaches you, where, and when.">
        <PreferencesForm slug={slug} prefs={s.prefs} configured={CONFIGURED} teams={teams} />
      </SectionCard>
      <SectionCard title="Browser push" icon={BellRingIcon} description="Notifications on this device, even when TrueZehn is closed.">
        <PushDevice
          configured={Boolean(keys)}
          testPath={`/w/${slug}/notifications`}
          devices={devices.map((d) => ({ id: d.id, label: d.label, lastSuccess: d.lastSuccessAt ? formatDate(d.lastSuccessAt, workspace.dateFormat, workspace.timezone, { withTime: true }) : null, lastError: d.lastError }))}
        />
      </SectionCard>
      <SectionCard title="Focus and snooze" icon={MoonIcon} description="Hold interruptions for a while. Notifications still collect in the centre.">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">Focus mode</p>
            <HoldForm slug={slug} what="focus" until={fmt(s.focusUntil)} />
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">Snooze everything</p>
            <HoldForm slug={slug} what="snooze" until={fmt(s.snoozedUntil)} />
          </div>
        </div>
      </SectionCard>
    </>
  );
}

export default function NotificationPrefsPage(props: PageProps<"/w/[workspace]/settings/notifications">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Prefs params={props.params} />
    </Suspense>
  );
}
