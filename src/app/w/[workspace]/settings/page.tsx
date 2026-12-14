import { CameraIcon, LogOutIcon, PalmtreeIcon, UserRoundIcon } from "lucide-react";
import { LeaveForm } from "@/components/settings/time-off";
import { formatDate } from "@/lib/time";
import { myLeave } from "@/server/checkins/service";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AvatarForm } from "@/components/people/avatar-form";
import { ProfileForm } from "@/components/people/profile-form";
import { LeaveWorkspaceButton } from "@/components/settings/leave-workspace";
import { SectionCard } from "@/components/shared/section-card";
import { PageSkeleton } from "@/components/shell/shell-skeleton";
import { getMyProfile, listMembers } from "@/server/members/service";
import { requireWorkspace } from "@/server/workspaces/context";

export const metadata: Metadata = { title: "Your profile" };

async function MyProfile({ params }: { params: PageProps<"/w/[workspace]/settings">["params"] }) {
  const { workspace: slug } = await params;
  const { actor, workspace, user } = await requireWorkspace(slug);
  const [profile, members, leave] = await Promise.all([getMyProfile(actor), listMembers(actor), myLeave(actor)]);
  const people = members.filter((m) => m.status === "active" && m.memberId !== actor.memberId && m.memberType === "human");

  return (
    <>
      <SectionCard title="Photo" icon={CameraIcon} description="Shown next to your name in this workspace.">
        <AvatarForm slug={slug} name={user.name} avatarKey={profile?.avatarKey ?? null} />
      </SectionCard>
      <SectionCard
        title="Profile"
        icon={UserRoundIcon}
        description={
          <>
            How you appear in {workspace.name}. Your name and password live in{" "}
            <Link href="/account" className="underline underline-offset-4">
              Account
            </Link>
            .
          </>
        }
      >
        <ProfileForm
          slug={slug}
          workspaceZone={workspace.timezone}
          people={people}
          defaults={{
            title: profile?.title ?? null,
            bio: profile?.bio ?? null,
            timezone: profile?.timezone ?? null,
            locale: profile?.locale ?? null,
            workingHours: profile?.workingHours ?? null,
            managerMemberId: profile?.managerMemberId ?? null,
          }}
        />
      </SectionCard>
      <SectionCard title="Time off" icon={PalmtreeIcon} description="Your leave. You won't be expected to check in, and your brief catches you up when you're back.">
        <LeaveForm
          slug={slug}
          leave={leave.map((l) => ({
            id: l.id,
            note: l.note,
            label: `${formatDate(`${l.startsOn}T12:00:00Z`, workspace.dateFormat, "UTC")} to ${formatDate(`${l.endsOn}T12:00:00Z`, workspace.dateFormat, "UTC")}`,
          }))}
        />
      </SectionCard>
      <SectionCard title="Leave workspace" icon={LogOutIcon} description="Your account stays. You'd need a new invite to come back.">
        <LeaveWorkspaceButton slug={slug} name={workspace.name} />
      </SectionCard>
    </>
  );
}

export default function SettingsProfilePage(props: PageProps<"/w/[workspace]/settings">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MyProfile params={props.params} />
    </Suspense>
  );
}
